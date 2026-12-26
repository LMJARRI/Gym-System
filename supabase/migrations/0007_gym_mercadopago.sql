-- Each gym links its own Mercado Pago account (OAuth) and is paid directly there.
-- Tokens are stored encrypted by the server and are only readable with the service role.

create table if not exists public.gym_mp_accounts (
  gym_id uuid primary key references public.gyms(id) on delete cascade,
  mp_user_id text not null check (mp_user_id ~ '^[0-9]{1,20}$'),
  nickname text check (char_length(nickname) <= 120),
  access_token_enc text not null,
  refresh_token_enc text,
  live_mode boolean not null,
  status text not null default 'connected' check (status in ('connected', 'relink')),
  expires_at timestamptz not null,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists gym_mp_accounts_user_idx on public.gym_mp_accounts (mp_user_id);
-- No policies and no audit trigger on purpose: tokens must not reach the browser nor audit_log.
alter table public.gym_mp_accounts enable row level security;
revoke all on public.gym_mp_accounts from anon, authenticated;
grant select on public.gym_mp_accounts to service_role;

-- A payment link belongs to the account that created it and stops being offered after mp_expires_at.
alter table public.payments
  add column if not exists mp_user_id text,
  add column if not exists mp_expires_at timestamptz;
grant update (mp_user_id, mp_expires_at) on public.payments to service_role;

-- What the app may know. Students only learn whether they can pay online and if it is a test.
create or replace function public.my_gym_mp() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case
    when a.gym_id is null then jsonb_build_object('connected', false)
    when public.is_gym_owner(a.gym_id) then jsonb_build_object(
      'connected', a.status = 'connected', 'needs_relink', a.status = 'relink', 'live_mode', a.live_mode,
      'mp_user_id', a.mp_user_id, 'nickname', a.nickname, 'connected_at', a.connected_at)
    else jsonb_build_object('connected', a.status = 'connected', 'live_mode', a.live_mode)
  end
  from (select public.current_gym_id() as id) g
  left join public.gym_mp_accounts a on a.gym_id = g.id
$$;

-- Links (or replaces) the account. The server has already checked that p_actor owns the gym.
create or replace function public.system_link_mp_account(
  p_gym uuid, p_actor uuid, p_mp_user_id text, p_nickname text, p_access_enc text, p_refresh_enc text,
  p_live_mode boolean, p_expires_at timestamptz
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_old text;
begin
  select mp_user_id into v_old from public.gym_mp_accounts where gym_id = p_gym for update;
  insert into public.gym_mp_accounts (gym_id, mp_user_id, nickname, access_token_enc, refresh_token_enc, live_mode, expires_at)
  values (p_gym, p_mp_user_id, left(p_nickname, 120), p_access_enc, p_refresh_enc, p_live_mode, p_expires_at)
  on conflict (gym_id) do update set
    mp_user_id = excluded.mp_user_id, nickname = excluded.nickname, access_token_enc = excluded.access_token_enc,
    refresh_token_enc = excluded.refresh_token_enc, live_mode = excluded.live_mode, expires_at = excluded.expires_at,
    status = 'connected', connected_at = now(), updated_at = now();
  if v_old is distinct from p_mp_user_id then
    update public.payments set status = 'void', review_notes = 'Cambió la cuenta de Mercado Pago del gimnasio'
    where gym_id = p_gym and method = 'mercadopago' and status = 'checkout';
  end if;
  insert into public.audit_log (gym_id, actor_id, action, entity, entity_id, old_data, new_data)
  values (p_gym, p_actor, 'link', 'mercadopago', p_gym::text,
    case when v_old is not null then jsonb_build_object('mp_user_id', v_old) end,
    jsonb_build_object('mp_user_id', p_mp_user_id, 'live_mode', p_live_mode));
end;
$$;

create or replace function public.system_unlink_mp_account(p_gym uuid, p_actor uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_old text;
begin
  delete from public.gym_mp_accounts where gym_id = p_gym returning mp_user_id into v_old;
  if v_old is null then return; end if;
  update public.payments set status = 'void', review_notes = 'Se desvinculó la cuenta de Mercado Pago del gimnasio'
  where gym_id = p_gym and method = 'mercadopago' and status = 'checkout';
  insert into public.audit_log (gym_id, actor_id, action, entity, entity_id, old_data)
  values (p_gym, p_actor, 'unlink', 'mercadopago', p_gym::text, jsonb_build_object('mp_user_id', v_old));
end;
$$;

-- p_old_refresh_enc avoids overwriting an account that was linked again while the token was being renewed.
create or replace function public.system_refresh_mp_account(
  p_gym uuid, p_old_refresh_enc text, p_access_enc text, p_refresh_enc text, p_expires_at timestamptz
) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.gym_mp_accounts set access_token_enc = p_access_enc, refresh_token_enc = p_refresh_enc,
    expires_at = p_expires_at, status = 'connected', updated_at = now()
  where gym_id = p_gym and refresh_token_enc = p_old_refresh_enc;
  return found;
end;
$$;

-- Mercado Pago no longer accepts the token: stop offering online payment and tell the owner once.
create or replace function public.system_flag_mp_relink(p_gym uuid, p_access_enc text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.gym_mp_accounts set status = 'relink', updated_at = now()
  where gym_id = p_gym and access_token_enc = p_access_enc and status = 'connected';
  if not found then return; end if;
  perform public.notify_owners(p_gym, 'mp_relink', 'Volvé a vincular Mercado Pago',
    'Mercado Pago dejó de aceptar la conexión. Hasta que la vincules de nuevo, tus alumnos no pueden pagar online.',
    '/app/gestion', 'mp_relink:' || md5(p_access_enc));
end;
$$;

revoke execute on function public.my_gym_mp() from public, anon;
grant execute on function public.my_gym_mp() to authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'public.system_link_mp_account(uuid, uuid, text, text, text, text, boolean, timestamptz)',
    'public.system_unlink_mp_account(uuid, uuid)',
    'public.system_refresh_mp_account(uuid, text, text, text, timestamptz)',
    'public.system_flag_mp_relink(uuid, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
