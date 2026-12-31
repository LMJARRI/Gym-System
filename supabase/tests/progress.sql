-- Progress per exercise. Runs after emails.sql.
\set ON_ERROR_STOP on
\set ownb '''00000000-0000-0000-0000-0000000000b0'''
\set stub '''00000000-0000-0000-0000-0000000000b1'''
\set ownc '''00000000-0000-0000-0000-0000000000c0'''
\set teach '''00000000-0000-0000-0000-0000000000f0'''
\set stu2 '''00000000-0000-0000-0000-0000000000f1'''
\set tea2 '''00000000-0000-0000-0000-0000000000f2'''
select id as gymb from public.gyms where name = 'Gym B' \gset
select id as e1 from public.exercises where name = 'Press banca' and gym_id = :'gymb' \gset
insert into public.workouts (id, gym_id, student_id, routine_name, routine_version, status, started_at) values
  ('00000000-0000-0000-0000-00000000aa01', :'gymb', :stub, 'R', 1, 'completed', now() - interval '9 days'),
  ('00000000-0000-0000-0000-00000000aa02', :'gymb', :stub, 'R', 1, 'completed', now() - interval '2 days'),
  ('00000000-0000-0000-0000-00000000aa03', :'gymb', :stub, 'R', 1, 'in_progress', now());
insert into public.workout_sets (workout_id, exercise_id, exercise_name, position, set_number, reps, weight_kg, completed) values
  ('00000000-0000-0000-0000-00000000aa01', :'e1', 'Press banca', 1, 1, 10, 40, true),
  ('00000000-0000-0000-0000-00000000aa01', :'e1', 'Press banca', 1, 2, 12, 30, true),
  ('00000000-0000-0000-0000-00000000aa01', :'e1', 'Press banca', 1, 3, 10, 90, false),
  ('00000000-0000-0000-0000-00000000aa02', :'e1', 'Press banca', 1, 1, 8, 45, true),
  ('00000000-0000-0000-0000-00000000aa02', :'e1', 'Press banca', 1, 2, null, 45, true),
  ('00000000-0000-0000-0000-00000000aa02', null, 'Dominadas', 2, 1, 6, null, true),
  ('00000000-0000-0000-0000-00000000aa03', :'e1', 'Press banca', 1, 1, 1, 200, true);
\set q 'select string_agg(concat_ws(''/'', x->>''name'', jsonb_array_length(x->''sessions'')), '','' order by x->>''name'') from jsonb_array_elements(public.exercise_progress(%L)) x'
select t.is('pr: student', t.val(:stub, format(:'q', :stub)), 'Dominadas/1,Press banca/2');
select t.is('pr: numbers', t.val(:stub, format($$select string_agg(concat_ws('|', s->>'sets', s->>'top_weight', s->>'top_reps', s->>'max_reps', s->>'volume', s->>'one_rm'), ' ; ') from jsonb_array_elements(public.exercise_progress(%L)) x, jsonb_array_elements(x->'sessions') s where x->>'name' = 'Press banca'$$, :stub)), '2|40.00|10|12|760.00|53.3 ; 2|45.00|8|8|360.00|57.0');
select t.is('pr: without weight', t.val(:stub, format($$select concat_ws('|', s->>'top_weight', s->>'top_reps', s->>'max_reps', s->>'volume') from jsonb_array_elements(public.exercise_progress(%L)) x, jsonb_array_elements(x->'sessions') s where x->>'name' = 'Dominadas'$$, :stub)), '6|6');
select t.is('pr: their teacher', t.val(:teach, format(:'q', :stub)), 'Dominadas/1,Press banca/2');
select t.is('pr: owner', t.val(:ownb, format(:'q', :stub)), 'Dominadas/1,Press banca/2');
select t.is('pr: another teacher', t.val(:tea2, format('select public.exercise_progress(%L)::text', :stub)), '[]');
select t.is('pr: another student', t.val(:stu2, format('select public.exercise_progress(%L)::text', :stub)), '[]');
select t.is('pr: another gym', t.val(:ownc, format('select public.exercise_progress(%L)::text', :stub)), '[]');
