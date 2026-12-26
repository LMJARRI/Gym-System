import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { MP_API, encryptToken, mpAppConfig, redirectUri, siteUrl } from '@/lib/mercadopago'
import { requestToken } from '@/lib/mercadopago-accounts'

/** Mercado Pago sends the owner back here with a one-time code, which is exchanged for the gym's own tokens. */
export async function GET(request: NextRequest) {
  const baseUrl = siteUrl(request.nextUrl.origin)
  const finish = (result: 'ok' | 'cancelado' | 'error') => {
    const response = NextResponse.redirect(`${baseUrl}/app/gestion?mp=${result}`)
    response.cookies.set('mp_oauth', '', { path: '/api/mercadopago/callback', maxAge: 0 })
    return response
  }

  const config = mpAppConfig()
  const [state, verifier, gymId] = (request.cookies.get('mp_oauth')?.value ?? '').split('.')
  const sp = request.nextUrl.searchParams
  if (!config || !state || !verifier || !gymId || sp.get('state') !== state) return finish('error')
  const code = sp.get('code')
  if (!code) return finish('cancelado')

  // The session decides, not the cookie: the same person must still own that gym.
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return finish('error')
  const { data: isOwner } = await supabase.rpc('is_gym_owner', { p_gym: gymId })
  if (isOwner !== true) return finish('error')

  const result = await requestToken(
    config,
    { grant_type: 'authorization_code', code, redirect_uri: redirectUri(baseUrl), code_verifier: verifier },
    config.testMode,
  )
  if (!result.ok) return finish('error')
  const { token } = result

  // Only so the owner can recognize the account; linking works without it.
  const nickname = await fetch(`${MP_API}/users/me`, { headers: { Authorization: `Bearer ${token.access_token}` }, cache: 'no-store' })
    .then(async (res) => (res.ok ? ((await res.json()) as { nickname?: string }).nickname : undefined))
    .catch(() => undefined)

  const { error } = await createAdminClient().rpc('system_link_mp_account', {
    p_gym: gymId,
    p_actor: user.id,
    p_mp_user_id: String(token.user_id),
    p_nickname: nickname ?? null,
    p_access_enc: encryptToken(token.access_token, config.clientSecret, gymId),
    p_refresh_enc: token.refresh_token ? encryptToken(token.refresh_token, config.clientSecret, gymId) : null,
    p_live_mode: config.testMode ? false : token.live_mode !== false,
    p_expires_at: new Date(Date.now() + token.expires_in * 1000).toISOString(),
  })
  if (error) {
    console.error('[mp/callback] could not link account:', error.code, error.message)
    return finish('error')
  }
  return finish('ok')
}
