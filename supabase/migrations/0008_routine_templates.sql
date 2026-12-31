-- Saved routines ("rutinas guardadas"): a routine without a student, shared by the gym's owners and teachers,
-- that can be given to one or many students. Each student gets an independent copy.

create table if not exists public.routine_templates (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  description text check (char_length(description) <= 1000),
  goal text check (char_length(goal) <= 200),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists routine_templates_gym_idx on public.routine_templates (gym_id, name);

create table if not exists public.routine_template_exercises (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.routine_templates(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id),
  position integer not null check (position between 1 and 100),
  sets integer not null check (sets between 1 and 50),
  reps text check (char_length(reps) <= 20),
  weight_kg numeric(6, 2) check (weight_kg between 0 and 1000),
  rest_seconds integer check (rest_seconds between 0 and 3600),
  duration_seconds integer check (duration_seconds between 0 and 86400),
  distance_m numeric(9, 2) check (distance_m between 0 and 1000000),
  notes text check (char_length(notes) <= 300),
  unique (template_id, position)
);

-- Where an assigned routine came from. Deleting the saved routine never touches the students' copies.
alter table public.routines add column if not exists template_id uuid references public.routine_templates(id) on delete set null;
create index if not exists routines_template_idx on public.routines (template_id) where template_id is not null;

alter table public.routine_templates enable row level security;
alter table public.routine_template_exercises enable row level security;
revoke all on public.routine_templates, public.routine_template_exercises from anon, authenticated;
grant select on public.routine_templates, public.routine_template_exercises to authenticated;

drop policy if exists routine_templates_select on public.routine_templates;
create policy routine_templates_select on public.routine_templates for select to authenticated
  using (gym_id = public.current_gym_id() and public.current_app_role() in ('owner', 'teacher'));
drop policy if exists routine_template_exercises_select on public.routine_template_exercises;
create policy routine_template_exercises_select on public.routine_template_exercises for select to authenticated
  using (exists (select 1 from public.routine_templates t where t.id = template_id));

-- Everybody in the staff can use a saved routine; only its author and the owners can change it.
create or replace function public.can_edit_routine_template(p_template uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.routine_templates t
    where t.id = p_template and t.gym_id = public.current_gym_id()
      and (public.current_app_role() = 'owner' or (public.current_app_role() = 'teacher' and t.created_by = auth.uid()))
  )
$$;

create or replace function public.save_routine_template(p_template uuid, p jsonb) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_gym uuid := public.current_gym_id();
  v_role public.app_role := public.current_app_role();
  v_id uuid;
  v_ex jsonb;
  v_pos integer := 0;
begin
  if v_role is null or v_role not in ('owner', 'teacher') then raise exception 'forbidden' using errcode = '42501'; end if;
  if char_length(trim(coalesce(p ->> 'name', ''))) = 0 then raise exception 'name_required'; end if;
  if jsonb_typeof(p -> 'exercises') is distinct from 'array' or jsonb_array_length(p -> 'exercises') = 0 then
    raise exception 'exercises_required';
  end if;
  if jsonb_array_length(p -> 'exercises') > 100 then raise exception 'too_many_exercises'; end if;

  if p_template is null then
    insert into public.routine_templates (gym_id, name, description, goal, created_by)
    values (v_gym, trim(p ->> 'name'), nullif(trim(p ->> 'description'), ''), nullif(trim(p ->> 'goal'), ''), auth.uid())
    returning id into v_id;
  else
    if not public.can_edit_routine_template(p_template) then raise exception 'forbidden' using errcode = '42501'; end if;
    update public.routine_templates set
      name = trim(p ->> 'name'), description = nullif(trim(p ->> 'description'), ''),
      goal = nullif(trim(p ->> 'goal'), ''), updated_at = now()
    where id = p_template returning id into v_id;
    delete from public.routine_template_exercises where template_id = v_id;
  end if;

  for v_ex in select value from jsonb_array_elements(p -> 'exercises') loop
    v_pos := v_pos + 1;
    if not exists (select 1 from public.exercises where id = (v_ex ->> 'exercise_id')::uuid and gym_id = v_gym) then
      raise exception 'exercise_not_found';
    end if;
    insert into public.routine_template_exercises
      (template_id, exercise_id, position, sets, reps, weight_kg, rest_seconds, duration_seconds, distance_m, notes)
    values (v_id, (v_ex ->> 'exercise_id')::uuid, v_pos, coalesce((v_ex ->> 'sets')::integer, 3),
      nullif(trim(v_ex ->> 'reps'), ''), nullif(v_ex ->> 'weight_kg', '')::numeric, nullif(v_ex ->> 'rest_seconds', '')::integer,
      nullif(v_ex ->> 'duration_seconds', '')::integer, nullif(v_ex ->> 'distance_m', '')::numeric, nullif(trim(v_ex ->> 'notes'), ''));
  end loop;
  return v_id;
end;
$$;

create or replace function public.delete_routine_template(p_template uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.can_edit_routine_template(p_template) then raise exception 'forbidden' using errcode = '42501'; end if;
  delete from public.routine_templates where id = p_template;
end;
$$;

-- Gives the saved routine to several students at once: all of them or none. Students who already have it active are
-- skipped, so a repeated click never duplicates it. save_routine checks permission on each student and notifies them.
create or replace function public.assign_routine_template(
  p_template uuid, p_students uuid[], p_starts_on date, p_ends_on date, p_teacher uuid
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_t public.routine_templates;
  v_exercises jsonb;
  v_student uuid;
  v_routine uuid;
  v_assigned integer := 0;
  v_skipped integer := 0;
  v_role public.app_role := public.current_app_role();
begin
  if v_role is null or v_role not in ('owner', 'teacher') then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_t from public.routine_templates where id = p_template and gym_id = public.current_gym_id() for update;
  if v_t.id is null then raise exception 'template_not_found'; end if;
  if coalesce(cardinality(p_students), 0) = 0 then raise exception 'students_required'; end if;
  if cardinality(p_students) > 200 then raise exception 'too_many_students'; end if;

  select jsonb_agg(jsonb_build_object('exercise_id', e.exercise_id, 'sets', e.sets, 'reps', e.reps, 'weight_kg', e.weight_kg,
      'rest_seconds', e.rest_seconds, 'duration_seconds', e.duration_seconds, 'distance_m', e.distance_m, 'notes', e.notes)
    order by e.position)
  into v_exercises from public.routine_template_exercises e where e.template_id = v_t.id;

  for v_student in select distinct s from unnest(p_students) s loop
    if exists (select 1 from public.routines where template_id = v_t.id and student_id = v_student and status = 'active') then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    v_routine := public.save_routine(null, jsonb_build_object(
      'student_id', v_student, 'teacher_id', p_teacher, 'name', v_t.name, 'goal', v_t.goal, 'description', v_t.description,
      'starts_on', p_starts_on, 'ends_on', p_ends_on, 'status', 'active', 'exercises', v_exercises));
    update public.routines set template_id = v_t.id where id = v_routine;
    v_assigned := v_assigned + 1;
  end loop;
  return jsonb_build_object('assigned', v_assigned, 'skipped', v_skipped);
end;
$$;

drop trigger if exists audit_routine_templates on public.routine_templates;
create trigger audit_routine_templates after insert or update or delete on public.routine_templates
  for each row execute function public.audit_trigger();

do $$
declare f text;
begin
  foreach f in array array[
    'public.can_edit_routine_template(uuid)',
    'public.save_routine_template(uuid, jsonb)',
    'public.delete_routine_template(uuid)',
    'public.assign_routine_template(uuid, uuid[], date, date, uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
