-- One student's history per exercise and training session, for the progress charts.
-- security invoker: the existing policies decide who can read it (the student, their teachers and the gym's owners).
create or replace function public.exercise_progress(p_student uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with sets as (
    select coalesce(s.exercise_id::text, lower(s.exercise_name)) as key, s.exercise_id, s.exercise_name,
      w.id as workout_id, w.started_at, s.reps, s.duration_seconds, s.distance_m, nullif(s.weight_kg, 0) as weight_kg,
      max(nullif(s.weight_kg, 0)) over (partition by w.id, coalesce(s.exercise_id::text, lower(s.exercise_name))) as top
    from public.workouts w join public.workout_sets s on s.workout_id = w.id
    where w.student_id = p_student and w.status <> 'in_progress' and s.completed
      and w.started_at > now() - interval '2 years'
  ), sessions as (
    select key, workout_id, started_at,
      max((exercise_id)::text) as exercise_id, max(exercise_name) as exercise_name,
      count(*) as sets,
      max(top) as top_weight,
      max(reps) filter (where weight_kg is not distinct from top) as top_reps,
      max(reps) as max_reps,
      sum(reps) as total_reps,
      sum(weight_kg * reps) as volume,
      -- Epley. Past 12 repetitions the estimate stops being meaningful.
      round(max(case when reps = 1 then weight_kg when reps between 2 and 12 then weight_kg * (1 + reps / 30.0) end), 1) as one_rm,
      sum(duration_seconds) as duration_seconds,
      sum(distance_m) as distance_m
    from sets group by key, workout_id, started_at
  )
  select coalesce(jsonb_agg(x.item order by x.last_at desc, x.key), '[]'::jsonb)
  from (
    select s.key, max(s.started_at) as last_at, jsonb_build_object(
      'key', s.key,
      'name', coalesce(max(e.name), (array_agg(s.exercise_name order by s.started_at desc))[1]),
      'muscle_group', max(e.muscle_group),
      'sessions', jsonb_agg(jsonb_build_object(
        'at', s.started_at, 'sets', s.sets, 'top_weight', s.top_weight, 'top_reps', s.top_reps, 'max_reps', s.max_reps,
        'total_reps', s.total_reps, 'volume', s.volume, 'one_rm', s.one_rm,
        'duration_seconds', s.duration_seconds, 'distance_m', s.distance_m) order by s.started_at)
    ) as item
    from sessions s left join public.exercises e on e.id::text = s.exercise_id
    group by s.key
  ) x
$$;
revoke execute on function public.exercise_progress(uuid) from public, anon;
grant execute on function public.exercise_progress(uuid) to authenticated;
