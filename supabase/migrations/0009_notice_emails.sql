-- Expiry notices are also sent by email to students. The server claims a batch, sends it and gives back what failed.
alter table public.notifications add column if not exists emailed_at timestamptz;

create or replace function public.system_claim_notice_emails(p_limit integer)
returns table (id uuid, email text, title text, body text, link text, gym_name text)
language sql volatile security definer set search_path = '' as $$
  with picked as (
    select n.id
    from public.notifications n
    join public.profiles p on p.id = n.recipient_id
    join public.gyms g on g.id = n.gym_id
    where n.emailed_at is null
      and n.type in ('membership_expiring', 'membership_expired')
      and n.created_at > now() - interval '2 days'
      and p.role = 'student' and p.gym_id = n.gym_id and p.account_status = 'active' and p.email is not null
      and g.status = 'active'
    order by n.created_at
    limit least(greatest(p_limit, 0), 500)
    for update of n skip locked
  ), claimed as (
    update public.notifications n set emailed_at = now() from picked where n.id = picked.id
    returning n.id, n.recipient_id, n.gym_id, n.title, n.body, n.link
  )
  select c.id, p.email, c.title, c.body, c.link, g.name
  from claimed c join public.profiles p on p.id = c.recipient_id join public.gyms g on g.id = c.gym_id
$$;

create or replace function public.system_release_notice_emails(p_ids uuid[]) returns void
language sql volatile security definer set search_path = '' as $$
  update public.notifications set emailed_at = null where id = any(p_ids)
$$;

revoke execute on function public.system_claim_notice_emails(integer) from public, anon, authenticated;
revoke execute on function public.system_release_notice_emails(uuid[]) from public, anon, authenticated;
grant execute on function public.system_claim_notice_emails(integer) to service_role;
grant execute on function public.system_release_notice_emails(uuid[]) to service_role;
