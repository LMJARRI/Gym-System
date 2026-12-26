import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { authorizationUrl, isUuid, mpAppConfig, newOAuthAttempt, siteUrl } from '@/lib/mercadopago'

const NO_STORE = { 'Cache-Control': 'no-store' }
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE })

async function ownerGym() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null
  const { data: gymId } = await supabase.rpc('current_gym_id')
  if (!isUuid(gymId)) return null
  const { data: isOwner } = await supabase.rpc('is_gym_owner', { p_gym: gymId })
  return isOwner === true ? { gymId, userId: user.id } : null
}

/** Owner only. Starts linking: returns the Mercado Pago page where the owner authorizes the app. */
export async function POST(request: NextRequest) {
  const owner = await ownerGym()
  if (!owner) return fail(403, 'Solo el dueño puede vincular Mercado Pago.')
  const config = mpAppConfig()
  if (!config) return fail(503, 'Mercado Pago todavía no está configurado en el sistema.')

  const baseUrl = siteUrl(request.nextUrl.origin)
  // The cookie below must come back to this same address.
  if (new URL(baseUrl).host !== request.headers.get('host')) return fail(409, `Entrá desde ${baseUrl} para vincular Mercado Pago.`)

  const { state, verifier } = newOAuthAttempt()
  const response = NextResponse.json({ url: authorizationUrl({ clientId: config.clientId, state, verifier, baseUrl }) }, { headers: NO_STORE })
  response.cookies.set('mp_oauth', `${state}.${verifier}.${owner.gymId}`, {
    httpOnly: true,
    secure: baseUrl.startsWith('https:'),
    sameSite: 'lax',
    path: '/api/mercadopago/callback',
    maxAge: 600,
  })
  return response
}

/** Owner only. Forgets the gym's account and its tokens. */
export async function DELETE() {
  const owner = await ownerGym()
  if (!owner) return fail(403, 'Solo el dueño puede desvincular Mercado Pago.')
  const { error } = await createAdminClient().rpc('system_unlink_mp_account', { p_gym: owner.gymId, p_actor: owner.userId })
  if (error) {
    console.error('[mp/account] unlink failed:', error.code, error.message)
    return fail(500, 'No se pudo desvincular la cuenta.')
  }
  return NextResponse.json({ ok: true }, { headers: NO_STORE })
}
