-- Expiry notices by email. Runs after routines.sql.
\set ON_ERROR_STOP on
\set ownb '''00000000-0000-0000-0000-0000000000b0'''
\set stub '''00000000-0000-0000-0000-0000000000b1'''
delete from public.notifications where type like 'membership_%';
update public.memberships set status = 'active', starts_on = public.gym_local_date(gym_id) - 20, ends_on = public.gym_local_date(gym_id) + 1 where student_id = :stub;
select public.run_membership_notices() \gset
select t.is('em: owner cannot claim', t.try(:ownb, 'select * from public.system_claim_notice_emails(10)'), 'permission denied for function system_claim_notice_emails');
select id as n, email as who from public.system_claim_notice_emails(10) \gset
select t.is('em: goes to the student only', :'who', 'alumnob@x.com');
select t.is('em: claimed once', (select count(*)::text from public.system_claim_notice_emails(10)), '0');
select public.system_release_notice_emails(array[:'n']::uuid[]);
update public.gyms set status = 'suspended' where name = 'Gym B';
select t.is('em: suspended gym sends nothing', (select count(*)::text from public.system_claim_notice_emails(10)), '0');
update public.gyms set status = 'active' where name = 'Gym B';
select t.is('em: failed one is retried', (select count(*)::text from public.system_claim_notice_emails(10)), '1');
