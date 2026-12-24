-- Platform panel: the person who runs the whole system (not a gym owner) sees every gym, creates gyms by hand,
-- tracks what each one pays for the service and can suspend it.
-- Also makes "inactive account" and "suspended gym" effective in the database, not only in the screens.

------------------------------------------------------------------------------
-- Tables
------------------------------------------------------------------------------
alter table public.gyms
  add column if not exists status text not null default 'active' check (status in ('active', 'suspended'));

-- Who runs the platform. Rows are only added from the server (pnpm platform:admin), never from the app.
create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.platform_settings (
  id boolean primary key default true check (id),
  allow_self_service boolean not null default true
);
insert into public.platform_settings (id) values (true) on conflict (id) do nothing;

-- Commercial data about each gym. Separate from gyms because everybody in a gym can read their gyms row.
create table if not exists public.platform_gym_details (
  gym_id uuid primary key references public.gyms(id) on delete cascade,
  plan_name text check (char_length(plan_name) <= 80),
  monthly_fee numeric(12, 2) check (monthly_fee >= 0),
  fee_currency text not null default 'ARS' check (fee_currency ~ '^[A-Z]{3}$'),
  paid_until date,
  notes text check (char_length(notes) <= 2000),
  suspend_reason text check (char_length(suspend_reason) <= 300),
  updated_at timestamptz not null default now()
);

-- No policies on purpose: only the security definer functions below touch these tables.
alter table public.platform_admins enable row level security;
alter table public.platform_settings enable row level security;
alter table public.platform_gym_details enable row level security;
revoke all on public.platform_admins, public.platform_settings, public.platform_gym_details from anon, authenticated;

------------------------------------------------------------------------------
-- Helpers. An inactive account, or any account of a suspended gym, stops having a gym and a role.
-- Every policy and owner RPC is built on these four functions, so all of them are covered at once.
------------------------------------------------------------------------------
create or replace function public.current_gym_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.gym_id from public.profiles p join public.gyms g on g.id = p.gym_id
  where p.id = auth.uid() and p.account_status = 'active' and g.status = 'active'
$$;

create or replace function public.current_app_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p join public.gyms g on g.id = p.gym_id
  where p.id = auth.uid() and p.account_status = 'active' and g.status = 'active'
$$;

create or replace function public.is_gym_owner(p_gym uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join public.gyms g on g.id = p.gym_id
    where p.id = auth.uid() and p.gym_id = p_gym and p.role = 'owner'
      and p.account_status = 'active' and g.status = 'active'
  )
$$;

create or replace function public.is_teacher_of(p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.teacher_students ts
    join public.profiles p on p.id = ts.teacher_id
    join public.gyms g on g.id = ts.gym_id
    where ts.teacher_id = auth.uid() and ts.student_id = p_student
      and p.role = 'teacher' and p.gym_id = ts.gym_id
      and p.account_status = 'active' and g.status = 'active'
  )
$$;

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid())
$$;

-- Student and scanner RPCs read profiles directly instead of using the helpers, so new activity is stopped here.
-- Only inserts: a Mercado Pago webhook must still be able to confirm a payment that was already started.
create or replace function public.block_suspended_gym() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.gyms where id = new.gym_id and status = 'suspended') then
    raise exception 'gym_suspended' using errcode = '42501';
  end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['qr_tokens', 'access_events', 'payments', 'membership_periods', 'workouts'] loop
    execute format('drop trigger if exists block_suspended_%1$s on public.%1$I', t);
    execute format('create trigger block_suspended_%1$s before insert on public.%1$I for each row execute function public.block_suspended_gym()', t);
  end loop;
end $$;

------------------------------------------------------------------------------
-- Onboarding: self-service creation can be switched off; nobody joins a suspended gym.
------------------------------------------------------------------------------
create or replace function public.self_service_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_platform_admin() or coalesce((select allow_self_service from public.platform_settings where id), true)
$$;

create or replace function public.create_gym(p_name text, p_timezone text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_gym uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not public.self_service_enabled() then raise exception 'self_service_disabled'; end if;
  if exists (select 1 from public.profiles where id = auth.uid() and gym_id is not null) then
    raise exception 'already_in_gym';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'invalid_timezone';
  end if;
  insert into public.gyms (name, timezone) values (trim(p_name), p_timezone) returning id into v_gym;
  update public.profiles set gym_id = v_gym, role = 'owner', member_number = 1 where id = auth.uid();
  return v_gym;
end;
$$;

create or replace function public.join_gym(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_gym uuid; v_next integer;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if exists (select 1 from public.profiles where id = auth.uid() and gym_id is not null) then
    raise exception 'already_in_gym';
  end if;
  select id into v_gym from public.gyms where join_code = upper(trim(p_code)) and status = 'active' for update;
  if v_gym is null then raise exception 'invalid_code'; end if;
  select coalesce(max(member_number), 0) + 1 into v_next from public.profiles where gym_id = v_gym;
  update public.profiles set gym_id = v_gym, role = 'student', member_number = v_next where id = auth.uid();
  return v_gym;
end;
$$;

------------------------------------------------------------------------------
-- Panel: reads. Only totals per gym; students' personal data is never returned.
------------------------------------------------------------------------------
create or replace function public.platform_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'allow_self_service', (select allow_self_service from public.platform_settings where id),
    'gyms', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.created_at desc)
      from (
        select
          g.id, g.name, g.status, g.currency, g.created_at,
          d.plan_name, d.monthly_fee, coalesce(d.fee_currency, 'ARS') as fee_currency, d.paid_until,
          coalesce(d.paid_until < t.today, false) as overdue,
          p.students, p.owners, p.owner_name, p.owner_email,
          (select count(*) from public.memberships m
            where m.gym_id = g.id and m.status = 'active' and t.today between m.starts_on and m.ends_on) as memberships_active,
          (select coalesce(sum(y.amount), 0) from public.payments y
            where y.gym_id = g.id and y.status = 'approved'
              and public.gym_local_date(g.id, y.verified_at) >= date_trunc('month', t.today)::date) as income_month,
          (select public.gym_local_date(g.id, max(a.occurred_at)) from public.access_events a where a.gym_id = g.id) as last_access_on
        from public.gyms g
        cross join lateral (select public.gym_local_date(g.id) as today) t
        left join public.platform_gym_details d on d.gym_id = g.id
        cross join lateral (
          select
            count(*) filter (where x.role = 'student' and x.account_status = 'active') as students,
            count(*) filter (where x.role = 'owner') as owners,
            (array_agg(x.full_name order by x.joined_at, x.id) filter (where x.role = 'owner'))[1] as owner_name,
            (array_agg(x.email order by x.joined_at, x.id) filter (where x.role = 'owner'))[1] as owner_email
          from public.profiles x where x.gym_id = g.id
        ) p
      ) r
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.platform_gym(p_gym uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_g public.gyms; v_d public.platform_gym_details; v_today date;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_g from public.gyms where id = p_gym;
  if v_g.id is null then return null; end if;
  select * into v_d from public.platform_gym_details where gym_id = p_gym;
  v_today := public.gym_local_date(p_gym);
  return jsonb_build_object(
    'id', v_g.id, 'name', v_g.name, 'status', v_g.status, 'timezone', v_g.timezone, 'currency', v_g.currency,
    'join_code', v_g.join_code, 'phone', v_g.phone, 'contact_email', v_g.contact_email, 'address', v_g.address,
    'created_at', v_g.created_at,
    'plan_name', v_d.plan_name, 'monthly_fee', v_d.monthly_fee, 'fee_currency', coalesce(v_d.fee_currency, 'ARS'),
    'paid_until', v_d.paid_until, 'overdue', coalesce(v_d.paid_until < v_today, false),
    'notes', v_d.notes, 'suspend_reason', v_d.suspend_reason,
    'students', (select count(*) from public.profiles where gym_id = p_gym and role = 'student' and account_status = 'active'),
    'teachers', (select count(*) from public.profiles where gym_id = p_gym and role = 'teacher' and account_status = 'active'),
    'staff', (select count(*) from public.profiles where gym_id = p_gym and role = 'staff' and account_status = 'active'),
    'memberships_active', (select count(*) from public.memberships where gym_id = p_gym and status = 'active' and v_today between starts_on and ends_on),
    'income_month', (select coalesce(sum(amount), 0) from public.payments where gym_id = p_gym and status = 'approved'
      and public.gym_local_date(p_gym, verified_at) >= date_trunc('month', v_today)::date),
    'attendance_30d', (select count(*) from public.attendance_days where gym_id = p_gym and voided_at is null and local_date > v_today - 30),
    'last_access_at', (select max(occurred_at) from public.access_events where gym_id = p_gym),
    'owners', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'full_name', p.full_name, 'email', p.email, 'account_status', p.account_status,
        'pending', u.last_sign_in_at is null) order by p.joined_at, p.id)
      from public.profiles p join auth.users u on u.id = p.id
      where p.gym_id = p_gym and p.role = 'owner'
    ), '[]'::jsonb)
  );
end;
$$;

------------------------------------------------------------------------------
-- Panel: writes
------------------------------------------------------------------------------
create or replace function public.platform_create_gym(p_name text, p_timezone text, p_currency text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v_gym uuid;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if char_length(trim(coalesce(p_name, ''))) not between 2 and 120 then raise exception 'invalid_name'; end if;
  if upper(trim(coalesce(p_currency, ''))) !~ '^[A-Z]{3}$' then raise exception 'invalid_currency'; end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then raise exception 'invalid_timezone'; end if;
  insert into public.gyms (name, timezone, currency)
  values (trim(p_name), p_timezone, upper(trim(p_currency))) returning id into v_gym;
  insert into public.platform_gym_details (gym_id, fee_currency) values (v_gym, upper(trim(p_currency)));
  return v_gym;
end;
$$;

-- Saves the whole edit form: an empty value clears the field.
create or replace function public.platform_update_gym(p_gym uuid, p jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if char_length(trim(coalesce(p ->> 'name', ''))) not between 2 and 120 then raise exception 'invalid_name'; end if;
  if upper(trim(coalesce(p ->> 'fee_currency', ''))) !~ '^[A-Z]{3}$' then raise exception 'invalid_currency'; end if;
  if nullif(p ->> 'monthly_fee', '')::numeric < 0 then raise exception 'invalid_amount'; end if;

  update public.gyms set
    name = trim(p ->> 'name'),
    phone = nullif(trim(p ->> 'phone'), ''),
    contact_email = nullif(trim(p ->> 'contact_email'), ''),
    address = nullif(trim(p ->> 'address'), '')
  where id = p_gym;
  if not found then raise exception 'not_found'; end if;

  insert into public.platform_gym_details as d (gym_id, plan_name, monthly_fee, fee_currency, paid_until, notes)
  values (p_gym, nullif(trim(p ->> 'plan_name'), ''), nullif(p ->> 'monthly_fee', '')::numeric,
    upper(trim(p ->> 'fee_currency')), nullif(p ->> 'paid_until', '')::date, nullif(trim(p ->> 'notes'), ''))
  on conflict (gym_id) do update set
    plan_name = excluded.plan_name, monthly_fee = excluded.monthly_fee, fee_currency = excluded.fee_currency,
    paid_until = excluded.paid_until, notes = excluded.notes, updated_at = now();
end;
$$;

create or replace function public.platform_set_gym_status(p_gym uuid, p_status text, p_reason text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_status is null or p_status not in ('active', 'suspended') then raise exception 'invalid_status'; end if;
  if p_status = 'suspended' and char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required'; end if;
  update public.gyms set status = p_status where id = p_gym;
  if not found then raise exception 'not_found'; end if;
  insert into public.platform_gym_details as d (gym_id, suspend_reason)
  values (p_gym, case when p_status = 'suspended' then trim(p_reason) end)
  on conflict (gym_id) do update set suspend_reason = excluded.suspend_reason, updated_at = now();
end;
$$;

create or replace function public.platform_set_self_service(p_allow boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_allow is null then raise exception 'invalid_value'; end if;
  update public.platform_settings set allow_self_service = p_allow where id;
end;
$$;

------------------------------------------------------------------------------
-- Grants
------------------------------------------------------------------------------
revoke execute on function public.block_suspended_gym() from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'public.is_platform_admin()',
    'public.self_service_enabled()',
    'public.platform_overview()',
    'public.platform_gym(uuid)',
    'public.platform_create_gym(text, text, text)',
    'public.platform_update_gym(uuid, jsonb)',
    'public.platform_set_gym_status(uuid, text, text)',
    'public.platform_set_self_service(boolean)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
