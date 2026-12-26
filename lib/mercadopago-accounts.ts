import type { SupabaseClient } from '@supabase/supabase-js'
import { MP_API, decryptToken, encryptToken, mpAppConfig, type MpAppConfig } from '@/lib/mercadopago'

// Server only. `admin` is always the service-role client: tokens can't be read with a user session.

type AccountRow = {
  gym_id: string
  mp_user_id: string
  live_mode: boolean
  status: 'connected' | 'relink'
  access_token_enc: string
  refresh_token_enc: string | null
}
export type GymMpAccount = AccountRow & { accessToken: string }

export type MpTokenResponse = {
  access_token: string
  refresh_token?: string
  user_id: number | string
  expires_in: number
  live_mode?: boolean
}

const COLUMNS = 'gym_id, mp_user_id, live_mode, status, access_token_enc, refresh_token_enc'

function open(row: AccountRow): GymMpAccount | null {
  const config = mpAppConfig()
  // Accounts linked for testing stop working when the system goes live: simulated payments must never credit anything.
  if (!config || (!config.testMode && !row.live_mode)) return null
  const accessToken = decryptToken(row.access_token_enc, config.clientSecret, row.gym_id)
  return accessToken ? { ...row, accessToken } : null
}

export async function loadGymAccount(admin: SupabaseClient, gymId: string): Promise<GymMpAccount | null> {
  const { data, error } = await admin.from('gym_mp_accounts').select(COLUMNS).eq('gym_id', gymId).maybeSingle<AccountRow>()
  if (error) throw new Error(`gym_mp_accounts: ${error.message}`)
  return data ? open(data) : null
}

export async function loadGymAccountsByMpUser(admin: SupabaseClient, mpUserId: string): Promise<GymMpAccount[]> {
  const { data, error } = await admin.from('gym_mp_accounts').select(COLUMNS).eq('mp_user_id', mpUserId).order('updated_at', { ascending: false }).returns<AccountRow[]>()
  if (error) throw new Error(`gym_mp_accounts: ${error.message}`)
  return (data ?? []).flatMap((row) => open(row) ?? [])
}

export async function flagRelink(admin: SupabaseClient, account: Pick<AccountRow, 'gym_id' | 'access_token_enc'>) {
  const { error } = await admin.rpc('system_flag_mp_relink', { p_gym: account.gym_id, p_access_enc: account.access_token_enc })
  if (error) console.error('[mp] could not flag account:', error.message)
}

/** Calls /oauth/token. `rejected` means Mercado Pago refused the grant (retrying won't help). */
export async function requestToken(
  config: MpAppConfig,
  grant: { grant_type: 'authorization_code'; code: string; redirect_uri: string; code_verifier: string } | { grant_type: 'refresh_token'; refresh_token: string },
  testToken: boolean,
): Promise<{ ok: true; token: MpTokenResponse } | { ok: false; rejected: boolean }> {
  const res = await fetch(`${MP_API}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ client_id: config.clientId, client_secret: config.clientSecret, ...grant, ...(testToken ? { test_token: 'true' } : {}) }),
    cache: 'no-store',
  })
  const body = (await res.json().catch(() => null)) as (Partial<MpTokenResponse> & { error?: string }) | null
  if (!res.ok) {
    console.error('[mp/oauth] token request failed:', res.status, body?.error)
    return { ok: false, rejected: body?.error === 'invalid_grant' || body?.error === 'unauthorized_client' }
  }
  if (!body?.access_token || body.user_id == null || !body.expires_in) {
    console.error('[mp/oauth] incomplete token response')
    return { ok: false, rejected: false }
  }
  return { ok: true, token: body as MpTokenResponse }
}

/** Daily: renews the tokens that expire within 30 days (they last 180), so there is a month of retries. */
export async function refreshExpiringAccounts(admin: SupabaseClient) {
  const config = mpAppConfig()
  if (!config) return { renewed: 0, failed: 0 }
  const { data, error } = await admin
    .from('gym_mp_accounts')
    .select(COLUMNS)
    .eq('status', 'connected')
    .lt('expires_at', new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString())
    .order('expires_at')
    .limit(100)
    .returns<AccountRow[]>()
  if (error) throw new Error(error.message)

  let renewed = 0
  let failed = 0
  for (const row of data ?? []) {
    const refresh = row.refresh_token_enc && decryptToken(row.refresh_token_enc, config.clientSecret, row.gym_id)
    if (!refresh) {
      await flagRelink(admin, row)
      failed++
      continue
    }
    const result = await requestToken(config, { grant_type: 'refresh_token', refresh_token: refresh }, !row.live_mode)
    if (!result.ok) {
      if (result.rejected) await flagRelink(admin, row)
      failed++
      continue
    }
    const { token } = result
    const { error: saveError } = await admin.rpc('system_refresh_mp_account', {
      p_gym: row.gym_id,
      p_old_refresh_enc: row.refresh_token_enc,
      p_access_enc: encryptToken(token.access_token, config.clientSecret, row.gym_id),
      // Each refresh token works once: always keep the new one.
      p_refresh_enc: encryptToken(token.refresh_token ?? refresh, config.clientSecret, row.gym_id),
      p_expires_at: new Date(Date.now() + token.expires_in * 1000).toISOString(),
    })
    if (saveError) {
      console.error('[mp/refresh] could not save token:', saveError.message)
      failed++
    } else renewed++
  }
  return { renewed, failed }
}
