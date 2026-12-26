-- Bank transfer: the student sends a receipt and only the gym's owner can confirm it. Runs after mercadopago.sql.
\set ON_ERROR_STOP on
\set ownb '''00000000-0000-0000-0000-0000000000b0'''
\set stub '''00000000-0000-0000-0000-0000000000b1'''
\set ownc '''00000000-0000-0000-0000-0000000000c0'''
select id as gymb from public.gyms where name = 'Gym B' \gset
\set path :gymb '/00000000-0000-0000-0000-0000000000b1/'
select public.gym_local_date(:'gymb') as today \gset

select t.is('tr: renew', t.try(:ownb, format($$select public.owner_renew_membership(%L, 'from_end', null, gen_random_uuid())$$, :stub)), 'ok');
select balance_due as due from public.memberships where student_id = :stub \gset
select t.is('tr: owes', (:due > 0)::text, 'true');
select t.is('tr: needs receipt', t.try(:stub, format($$select public.submit_payment(%s, %L, %L, null, gen_random_uuid())$$, :due, :'today', :'path' || 'a.pdf')), 'receipt_not_uploaded');
select t.is('tr: cannot upload to other folder', (t.try(:stub, format($$insert into storage.objects(bucket_id, name) values ('receipts', %L)$$, :'gymb' || '/' || :ownb || '/a.pdf')) <> 'ok')::text, 'true');
select t.is('tr: upload', t.try(:stub, format($$insert into storage.objects(bucket_id, name) values ('receipts', %L), ('receipts', %L)$$, :'path' || 'a.pdf', :'path' || 'b.pdf')), 'ok');
select t.is('tr: submit', t.try(:stub, format($$select public.submit_payment(%s, %L, %L, null, gen_random_uuid())$$, :due, :'today', :'path' || 'a.pdf')), 'ok');
select id as pay from public.payments where receipt_path = :'path' || 'a.pdf' \gset
select t.is('tr: not credited yet', (select balance_due::text from public.memberships where student_id = :stub), :'due');
select t.is('tr: owner notified', (select count(*)::text from public.notifications where type = 'payment_submitted' and recipient_id = :ownb), '1');
select t.is('tr: owner sees receipt', t.val(:ownb, 'select count(*)::text from storage.objects'), '2');
select t.is('tr: other owner does not', t.val(:ownc, 'select count(*)::text from storage.objects'), '0');
select t.is('tr: student cannot approve', (t.try(:stub, format('select public.owner_review_payment(%L, true, null)', :'pay')) <> 'ok')::text, 'true');
select t.is('tr: other owner cannot approve', (t.try(:ownc, format('select public.owner_review_payment(%L, true, null)', :'pay')) <> 'ok')::text, 'true');
select t.is('tr: reject', t.try(:ownb, format($$select public.owner_review_payment(%L, false, 'No llegó')$$, :'pay')), 'ok');
select t.is('tr: rejected keeps debt', (select balance_due::text from public.memberships where student_id = :stub), :'due');
select t.is('tr: submit again', t.try(:stub, format($$select public.submit_payment(%s, %L, %L, null, gen_random_uuid())$$, :due, :'today', :'path' || 'b.pdf')), 'ok');
select id as pay2 from public.payments where receipt_path = :'path' || 'b.pdf' \gset
select t.is('tr: confirm', t.try(:ownb, format('select public.owner_review_payment(%L, true, null)', :'pay2')), 'ok');
select t.is('tr: credited', (select balance_due || '|' || status from public.memberships where student_id = :stub), '0.00|active');
select t.try(:ownb, format('select public.owner_review_payment(%L, true, null)', :'pay2')) as again \gset
select t.is('tr: confirming twice does not credit twice', (select count(*) || '|' || (select balance_due from public.memberships where student_id = :stub) from public.payments where id = :'pay2' and status = 'approved'), '1|0.00');
