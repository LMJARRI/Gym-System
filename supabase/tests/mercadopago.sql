-- Mercado Pago accounts per gym. Runs after platform.sql and reuses its users, gyms and helpers.
\set ON_ERROR_STOP on
\set ownb '''00000000-0000-0000-0000-0000000000b0'''
\set stub '''00000000-0000-0000-0000-0000000000b1'''
\set ownc '''00000000-0000-0000-0000-0000000000c0'''
select id as gymb from public.gyms where name = 'Gym B' \gset

select t.is('mp: not linked', t.val(:ownb, 'select public.my_gym_mp()::text'), '{"connected": false}');
select public.system_link_mp_account(:'gymb', :ownb, '111', 'GIMB', 'enc-a', 'enc-r', false, now() + interval '180 days');
select t.is('mp: owner sees account', t.val(:ownb, $$select concat_ws('|', m->>'connected', m->>'mp_user_id', m->>'nickname', m->>'live_mode') from (select public.my_gym_mp() m) x$$), 'true|111|GIMB|false');
select t.is('mp: student only sees connected', t.val(:stub, 'select public.my_gym_mp()::text'), '{"connected": true, "live_mode": false}');
select t.is('mp: other gym unaffected', t.val(:ownc, 'select public.my_gym_mp()::text'), '{"connected": false}');
select t.is('mp: owner cannot read tokens', t.try(:ownb, 'select * from public.gym_mp_accounts'), 'permission denied for table gym_mp_accounts');
select t.is('mp: owner cannot link directly', t.try(:ownb, format($$select public.system_link_mp_account(%L, auth.uid(), '9', 'x', 'a', 'b', true, now())$$, :'gymb')), 'permission denied for function system_link_mp_account');
select t.is('mp: owner cannot unlink directly', t.try(:ownc, format('select public.system_unlink_mp_account(%L, auth.uid())', :'gymb')), 'permission denied for function system_unlink_mp_account');
select t.is('mp: no tokens in audit', (select count(*)::text from public.audit_log where concat(old_data, new_data) like '%enc-%'), '0');

select t.is('mp: renew plan', t.try(:ownb, format($$select public.owner_renew_membership(%L, 'from_end', null, gen_random_uuid())$$, :stub)), 'ok');
select t.is('mp: checkout', t.try(:stub, 'select public.student_prepare_mp_payment(gen_random_uuid())'), 'ok');
select public.system_link_mp_account(:'gymb', :ownb, '111', 'GIMB', 'enc-a2', 'enc-r2', false, now() + interval '180 days');
select t.is('mp: same account keeps checkout', (select count(*)::text from public.payments where status = 'checkout'), '1');
select public.system_link_mp_account(:'gymb', :ownb, '222', 'OTRA', 'enc-b', 'enc-rb', false, now() + interval '180 days');
select t.is('mp: new account voids checkout', (select count(*)::text from public.payments where status = 'checkout'), '0');

select t.is('mp: stale refresh ignored', public.system_refresh_mp_account(:'gymb', 'enc-r', 'x', 'y', now())::text, 'false');
select t.is('mp: refresh', public.system_refresh_mp_account(:'gymb', 'enc-rb', 'enc-c', 'enc-rc', now() + interval '180 days')::text, 'true');
select public.system_flag_mp_relink(:'gymb', 'enc-b');
select t.is('mp: stale flag ignored', t.val(:stub, 'select public.my_gym_mp()::text'), '{"connected": true, "live_mode": false}');
select public.system_flag_mp_relink(:'gymb', 'enc-c');
select public.system_flag_mp_relink(:'gymb', 'enc-c');
select t.is('mp: relink disables payment', t.val(:stub, 'select public.my_gym_mp()::text'), '{"connected": false, "live_mode": false}');
select t.is('mp: owner notified once', (select count(*)::text from public.notifications where type = 'mp_relink' and recipient_id = :ownb), '1');

select t.is('mp: checkout again', t.try(:stub, 'select public.student_prepare_mp_payment(gen_random_uuid())'), 'ok');
select id as pay, amount as amt from public.payments where status = 'checkout' \gset
select t.is('mp: webhook approves', public.system_apply_mp_payment(:'pay', '9001', 'approved', :amt), 'approved');
select t.is('mp: webhook twice', public.system_apply_mp_payment(:'pay', '9001', 'approved', :amt), 'already_approved');
select t.is('mp: balance cleared', (select balance_due::text from public.memberships where student_id = :stub), '0.00');
select public.system_unlink_mp_account(:'gymb', :ownb);
select t.is('mp: unlinked', t.val(:ownb, 'select public.my_gym_mp()::text'), '{"connected": false}');
select t.is('mp: payments kept', (select count(*)::text from public.payments where mp_payment_id = '9001'), '1');
