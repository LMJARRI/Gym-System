-- Saved routines. Runs after transfer.sql.
\set ON_ERROR_STOP on
\set ownb '''00000000-0000-0000-0000-0000000000b0'''
\set stub '''00000000-0000-0000-0000-0000000000b1'''
\set ownc '''00000000-0000-0000-0000-0000000000c0'''
\set teach '''00000000-0000-0000-0000-0000000000f0'''
\set stu2 '''00000000-0000-0000-0000-0000000000f1'''
\set tea2 '''00000000-0000-0000-0000-0000000000f2'''
select id as gymb from public.gyms where name = 'Gym B' \gset
insert into auth.users (id, email, raw_user_meta_data) values (:teach, 'profe@x.com', '{"full_name":"Profe"}'), (:stu2, 'alumno2@x.com', '{"full_name":"Alumno 2"}'), (:tea2, 'profe2@x.com', '{"full_name":"Profe 2"}');
select public.admin_attach_member(:teach, :'gymb', 'teacher');
select public.admin_attach_member(:tea2, :'gymb', 'teacher');
select public.admin_attach_member(:stu2, :'gymb', 'student');
insert into public.teacher_students (gym_id, teacher_id, student_id) values (:'gymb', :teach, :stub);
insert into public.exercises (gym_id, name, muscle_group, kind) values (:'gymb', 'Press banca', 'Pecho', 'strength'), (:'gymb', 'Press militar', 'Hombros', 'strength');
insert into public.exercises (gym_id, name, muscle_group, kind) select id, 'Ajeno', 'Pecho', 'strength' from public.gyms where name = 'Gym C';
select id as e1 from public.exercises where name = 'Press banca' and gym_id = :'gymb' \gset
select id as e2 from public.exercises where name = 'Press militar' and gym_id = :'gymb' \gset
select id as ex from public.exercises where name = 'Ajeno' \gset
select format('{"name":"Pecho, hombro y tríceps","exercises":[{"exercise_id":"%s","sets":4,"reps":"8-12","weight_kg":"40","rest_seconds":"90"},{"exercise_id":"%s","sets":3,"reps":"10","weight_kg":""}]}', :'e1', :'e2') as body \gset
\set call 'select public.assign_routine_template(%L, %L::uuid[], ''2026-12-31'', null, null)::text'

select t.is('rt: student cannot create', t.try(:stub, format('select public.save_routine_template(null, %L)', :'body')), 'forbidden');
select t.is('rt: needs exercises', t.try(:teach, $$select public.save_routine_template(null, '{"name":"X"}')$$), 'exercises_required');
select t.is('rt: foreign exercise', t.try(:teach, format($$select public.save_routine_template(null, '{"name":"X","exercises":[{"exercise_id":"%s"}]}')$$, :'ex')), 'exercise_not_found');
select t.is('rt: teacher creates', t.try(:teach, format('select public.save_routine_template(null, %L)', :'body')), 'ok');
select id as tpl from public.routine_templates \gset
select t.is('rt: owner sees it', t.val(:ownb, 'select count(*)::text from public.routine_template_exercises'), '2');
select t.is('rt: other teacher sees it', t.val(:tea2, 'select count(*)::text from public.routine_templates'), '1');
select t.is('rt: student does not', t.val(:stub, 'select count(*)::text from public.routine_templates'), '0');
select t.is('rt: other gym does not', t.val(:ownc, 'select count(*)::text from public.routine_templates'), '0');
select t.is('rt: other teacher cannot edit', t.try(:tea2, format('select public.save_routine_template(%L, %L)', :'tpl', :'body')), 'forbidden');
select t.is('rt: other gym cannot delete', t.try(:ownc, format('select public.delete_routine_template(%L)', :'tpl')), 'forbidden');
select t.is('rt: other gym cannot assign', t.try(:ownc, format(:'call', :'tpl', array[:stub])), 'template_not_found');
select t.is('rt: teacher only own students, nothing is created', t.try(:teach, format(:'call', :'tpl', array[:stub, :stu2])) || (select count(*) from public.routines), 'forbidden0');
select t.is('rt: nobody selected', t.try(:ownb, format(:'call', :'tpl', '{}')), 'students_required');
select t.is('rt: teacher assigns', t.val(:teach, format(:'call', :'tpl', array[:stub])), '{"skipped": 0, "assigned": 1}');
select t.is('rt: owner assigns to both, no duplicates', t.val(:ownb, format(:'call', :'tpl', array[:stub, :stu2, :stu2])), '{"skipped": 1, "assigned": 1}');
select t.is('rt: exercises copied in order', (select string_agg(e.name || ' ' || re.sets || 'x' || re.reps || ' ' || coalesce(re.weight_kg::text, '-'), ', ' order by re.position) from public.routine_exercises re join public.routines r on r.id = re.routine_id join public.exercises e on e.id = re.exercise_id where r.student_id = :stu2), 'Press banca 4x8-12 40.00, Press militar 3x10 -');
select t.is('rt: students notified', (select count(*)::text from public.notifications where type = 'routine_assigned'), '2');
select t.is('rt: student trains with it', t.try(:stu2, 'select public.start_workout((select id from public.routines limit 1))'), 'ok');
select t.is('rt: owner edits', t.try(:ownb, format($$select public.save_routine_template(%L, '{"name":"Nueva","exercises":[{"exercise_id":"%s"}]}')$$, :'tpl', :'e1')), 'ok');
select t.is('rt: copies unchanged', (select string_agg(distinct name, ',') || (select count(*) from public.routine_exercises) from public.routines), 'Pecho, hombro y tríceps4');
select t.is('rt: author deletes', t.try(:teach, format('select public.delete_routine_template(%L)', :'tpl')), 'ok');
select t.is('rt: students keep theirs', (select count(*)::text from public.routines where status = 'active' and template_id is null), '2');
