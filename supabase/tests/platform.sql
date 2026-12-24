-- Permissions and behaviour of the platform panel. Any failed assert aborts with an error.
\set ON_ERROR_STOP on
create schema t;
grant usage on schema t to authenticated;
-- Runs a statement as a signed-in user (RLS applies) and returns 'ok' or the error message.
create function t.try(p_uid uuid, p_sql text) returns text language plpgsql as $$
begin
  perform set_config('request.uid', p_uid::text, true);
  set local role authenticated;
  execute p_sql;
  reset role;
  return 'ok';
exception when others then
  reset role;
  return sqlerrm;
end $$;
create function t.val(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.uid', p_uid::text, true);
  set local role authenticated;
  execute p_sql into v;
  reset role;
  return v;
end $$;
create function t.is(p_name text, p_got text, p_want text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception 'FAIL %: got [%], want [%]', p_name, p_got, p_want; end if;
  raise notice 'ok   %', p_name;
end $$;

insert into auth.users (id, email, raw_user_meta_data, last_sign_in_at) values
  ('00000000-0000-0000-0000-0000000000a0', 'admin@x.com', '{"full_name":"Admin"}', now()),
  ('00000000-0000-0000-0000-0000000000b0', 'duenob@x.com', '{"full_name":"Dueño B"}', now()),
  ('00000000-0000-0000-0000-0000000000b1', 'alumnob@x.com', '{"full_name":"Alumno B"}', now()),
  ('00000000-0000-0000-0000-0000000000b2', 'dueno2b@x.com', '{"full_name":"Dueño 2 B"}', now()),
  ('00000000-0000-0000-0000-0000000000c0', 'duenoc@x.com', '{"full_name":"Dueño C"}', now()),
  ('00000000-0000-0000-0000-0000000000d0', 'nuevo@x.com', '{"full_name":"Nuevo"}', null);
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000a0');

\set admin '''00000000-0000-0000-0000-0000000000a0'''
\set ownb '''00000000-0000-0000-0000-0000000000b0'''
\set stub '''00000000-0000-0000-0000-0000000000b1'''
\set own2 '''00000000-0000-0000-0000-0000000000b2'''
\set ownc '''00000000-0000-0000-0000-0000000000c0'''
\set newu '''00000000-0000-0000-0000-0000000000d0'''

select t.is('owner B creates gym', t.try(:ownb, $$select public.create_gym('Gym B','America/Argentina/Buenos_Aires')$$), 'ok');
select t.is('owner C creates gym', t.try(:ownc, $$select public.create_gym('Gym C','America/Argentina/Buenos_Aires')$$), 'ok');
select id as gymb, join_code as codeb from public.gyms where name = 'Gym B' \gset
select t.is('student joins', t.try(:stub, format('select public.join_gym(%L)', :'codeb')), 'ok');
select t.is('second owner joins', t.try(:own2, format('select public.join_gym(%L)', :'codeb')), 'ok');
select t.is('promoted to owner', t.try(:ownb, format('select public.owner_set_role(%L, ''owner'')', :own2)), 'ok');

-- Non-admins cannot use or read anything of the panel
select t.is('owner: overview', t.try(:ownb, 'select public.platform_overview()'), 'forbidden');
select t.is('owner: gym', t.try(:ownb, format('select public.platform_gym(%L)', :'gymb')), 'forbidden');
select t.is('owner: create', t.try(:ownb, $$select public.platform_create_gym('X1','UTC','ARS')$$), 'forbidden');
select t.is('owner: update', t.try(:ownb, format('select public.platform_update_gym(%L, ''{}'')', :'gymb')), 'forbidden');
select t.is('owner: status', t.try(:ownb, format('select public.platform_set_gym_status(%L,''active'',null)', :'gymb')), 'forbidden');
select t.is('owner: self service', t.try(:ownb, 'select public.platform_set_self_service(true)'), 'forbidden');
select t.is('owner: make self admin', t.try(:ownb, 'insert into public.platform_admins(user_id) values (auth.uid())'), 'permission denied for table platform_admins');
select t.is('owner: read details', t.try(:ownb, 'select * from public.platform_gym_details'), 'permission denied for table platform_gym_details');
select t.is('student: overview', t.try(:stub, 'select public.platform_overview()'), 'forbidden');
select t.is('owner B sees only gym B', t.val(:ownb, 'select string_agg(name, '','') from public.gyms'), 'Gym B');

-- Admin
select t.is('admin sees 2 gyms', t.val(:admin, $$select jsonb_array_length(public.platform_overview()->'gyms')::text$$), '2');
select t.is('admin create', t.try(:admin, $$select public.platform_create_gym(' Gym Manual ','America/Mexico_City','mxn')$$), 'ok');
select id as gymm from public.gyms where name = 'Gym Manual' \gset
select t.is('created currency', (select currency from public.gyms where id = :'gymm'), 'MXN');
select t.is('create bad tz', t.try(:admin, $$select public.platform_create_gym('Xx','Nope','ARS')$$), 'invalid_timezone');
select t.is('admin without gym has no owner powers', t.try(:admin, 'select public.owner_dashboard()'), 'forbidden');
select t.is('admin cannot read students', t.val(:admin, 'select count(*)::text from public.profiles'), '1');
select t.is('new gym has no owner', t.val(:admin, format($$select public.platform_gym(%L)->>'owners'$$, :'gymm')), '[]');
select public.admin_attach_member(:newu, :'gymm', 'owner');
select t.is('invited owner pending', t.val(:admin, format($$select public.platform_gym(%L)->'owners'->0->>'pending'$$, :'gymm')), 'true');
select t.is('update', t.try(:admin, format($$select public.platform_update_gym(%L, '{"name":"Gym B2","plan_name":"Pro","monthly_fee":"100.5","fee_currency":"usd","paid_until":"2020-01-01","notes":"n"}')$$, :'gymb')), 'ok');
select t.is('overdue', t.val(:admin, format($$select concat_ws('|', g->>'name', g->>'monthly_fee', g->>'fee_currency', g->>'overdue') from (select public.platform_gym(%L) g) x$$, :'gymb')), 'Gym B2|100.50|USD|true');
select t.is('update clears', t.try(:admin, format($$select public.platform_update_gym(%L, '{"name":"Gym B","monthly_fee":"","fee_currency":"ARS","paid_until":""}')$$, :'gymb')), 'ok');
select t.is('cleared', t.val(:admin, format($$select concat(g->>'monthly_fee', g->>'paid_until', g->>'overdue') from (select public.platform_gym(%L) g) x$$, :'gymb')), 'false');

-- Overview counts: income only approved
select t.is('plan', t.try(:ownb, format($$insert into public.plans(gym_id,name,price,duration_count,duration_unit) values (%L,'Mensual',1000,1,'month')$$, :'gymb')), 'ok');
select t.is('assign', t.try(:ownb, format($$select public.owner_assign_plan(%L,(select id from public.plans limit 1),public.gym_local_date(%L),null,null,gen_random_uuid())$$, :stub, :'gymb')), 'ok');
select t.is('payment', t.try(:ownb, format($$select public.owner_record_payment(%L,1000,'cash',null,public.gym_local_date(%L),null,gen_random_uuid())$$, :stub, :'gymb')), 'ok');
select t.is('overview numbers', t.val(:admin, $$select concat_ws('|', g->>'students', g->>'owners', g->>'memberships_active', g->>'income_month') from jsonb_array_elements(public.platform_overview()->'gyms') g where g->>'name'='Gym B'$$), '1|2|1|1000.00');

-- Suspension
select t.is('qr before', t.try(:stub, 'select public.issue_qr_token()'), 'ok');
select t.is('suspend needs reason', t.try(:admin, format('select public.platform_set_gym_status(%L,''suspended'','''')', :'gymb')), 'reason_required');
select t.is('suspend', t.try(:admin, format('select public.platform_set_gym_status(%L,''suspended'',''No pagó'')', :'gymb')), 'ok');
select t.is('suspended owner dashboard', t.try(:ownb, 'select public.owner_dashboard()'), 'forbidden');
select t.is('suspended owner sees no gym', t.val(:ownb, 'select count(*)::text from public.gyms'), '0');
select t.is('suspended owner still sees self', t.val(:ownb, 'select count(*)::text from public.profiles'), '1');
select t.is('suspended qr', t.try(:stub, 'select public.issue_qr_token()'), 'gym_suspended');
select t.is('suspended scan', t.try(:ownb, 'select public.validate_access_qr(null, gen_random_uuid())'), 'gym_suspended');
select t.is('suspended join', t.try(:admin, format('select public.join_gym(%L)', :'codeb')), 'invalid_code');
select t.is('other gym unaffected', t.try(:ownc, 'select public.owner_dashboard()'), 'ok');
select t.is('cron still runs', (public.run_membership_notices() >= 0)::text, 'true');
select t.is('reactivate', t.try(:admin, format('select public.platform_set_gym_status(%L,''active'',null)', :'gymb')), 'ok');
select t.is('owner back', t.try(:ownb, 'select public.owner_dashboard()'), 'ok');
select t.is('data kept', t.val(:ownb, 'select count(*)::text from public.payments'), '1');

-- An inactive account loses its powers
select t.is('deactivate owner 2', t.try(:ownb, format('select public.owner_set_account_status(%L,''inactive'')', :own2)), 'ok');
select t.is('inactive owner', t.try(:own2, 'select public.owner_dashboard()'), 'forbidden');
select t.is('inactive owner reads payments', t.val(:own2, 'select count(*)::text from public.payments'), '0');

-- Self-service switch
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e0', 'e@x.com');
select t.is('close', t.try(:admin, 'select public.platform_set_self_service(false)'), 'ok');
select t.is('closed', t.try('00000000-0000-0000-0000-0000000000e0', $$select public.create_gym('Gym E','UTC')$$), 'self_service_disabled');
select t.is('admin can still create own', t.try(:admin, $$select public.create_gym('Gym Admin','UTC')$$), 'ok');
