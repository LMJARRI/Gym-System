import type { SupabaseClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { confirmUrl } from '@/lib/auth-links'
import { alreadyRegisteredEmail, emailEnabled, inviteEmail, sendEmail, signUpEmail } from '@/lib/email'
import { siteUrl } from '@/lib/mercadopago'
import { clientIp, isRateLimited } from '@/lib/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'

const NO_STORE = { 'Cache-Control': 'no-store' }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE })

type NewAccount = { email: string; password: string; fullName: string }

export async function POST(request: NextRequest) {
  if (isRateLimited(`sign-up:${clientIp(request.headers)}`, 5)) return fail('rate_limited', 429)

  const body = (await request.json().catch(() => null)) as
    | { email?: unknown; password?: unknown; full_name?: unknown }
    | null
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  const fullName = typeof body?.full_name === 'string' ? body.full_name.trim().slice(0, 120) : ''

  if (!EMAIL_RE.test(email) || email.length > 254) return fail('invalid_email', 400)
  if (password.length < 8 || password.length > 72) return fail('weak_password', 400)
  if (fullName.length < 2) return fail('invalid_name', 400)

  const admin = createAdminClient()
  if (!emailEnabled()) return createConfirmed(admin, { email, password, fullName })
  if (isRateLimited(`sign-up:${email}`, 3)) return fail('rate_limited', 429)
  return createAndVerify(admin, { email, password, fullName }, siteUrl(request.nextUrl.origin))
}

/** Without an email provider there is no way to verify the address: the account is active right away. */
async function createConfirmed(admin: SupabaseClient, { email, password, fullName }: NewAccount) {
  const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } })
  if (!error) return NextResponse.json({ ok: true, verify: false }, { headers: NO_STORE })
  if (error.code === 'email_exists' || error.code === 'user_already_exists') return fail('cannot_create', 400)
  if (error.code === 'weak_password') return fail('weak_password', 400)
  console.error('[sign-up] createUser failed:', error.code, error.message)
  return fail('unexpected', 500)
}

/**
 * The account can't be used until the link sent to the address is opened. The answer is the same whether or not the
 * email already had an account: only its owner finds out, in the message.
 */
async function createAndVerify(admin: SupabaseClient, { email, password, fullName }: NewAccount, baseUrl: string) {
  const sent = (ok: boolean) => (ok ? NextResponse.json({ ok: true, verify: true }, { headers: NO_STORE }) : fail('email_failed', 502))

  const { data: profile, error: lookupError } = await admin
    .from('profiles')
    .select('id, gym:gyms!profiles_gym_id_fkey(name)')
    .eq('email', email)
    .limit(1)
    .maybeSingle<{ id: string; gym: { name: string } | null }>()
  if (lookupError) {
    console.error('[sign-up] lookup failed:', lookupError.code, lookupError.message)
    return fail('unexpected', 500)
  }

  if (profile) {
    const { data, error } = await admin.auth.admin.getUserById(profile.id)
    if (error || !data.user) return fail('unexpected', 500)
    if (data.user.email_confirmed_at) return sent(await sendEmail(email, alreadyRegisteredEmail(`${baseUrl}/auth/login`)))

    if (profile.gym) {
      // Invited by a gym and not used yet: whoever fills this form must not choose its password. Resend the invitation.
      const { data: invite, error: inviteError } = await admin.auth.admin.generateLink({ type: 'invite', email })
      if (inviteError || !invite.properties) {
        console.error('[sign-up] invite link failed:', inviteError?.code, inviteError?.message)
        return fail('unexpected', 500)
      }
      return sent(await sendEmail(email, inviteEmail(confirmUrl(baseUrl, invite.properties.hashed_token, 'invite', '/auth/reset-password'), profile.gym.name)))
    }

    // Signed up before without confirming: the last attempt counts.
    const { error: updateError } = await admin.auth.admin.updateUserById(profile.id, { password, user_metadata: { full_name: fullName } })
    if (updateError) return updateError.code === 'weak_password' ? fail('weak_password', 400) : fail('unexpected', 500)
  }

  const { data: link, error } = await admin.auth.admin.generateLink({ type: 'signup', email, password, options: { data: { full_name: fullName } } })
  if (error || !link.properties) {
    if (error?.code === 'weak_password') return fail('weak_password', 400)
    console.error('[sign-up] generateLink failed:', error?.code, error?.message)
    return fail('unexpected', 500)
  }
  return sent(await sendEmail(email, signUpEmail(confirmUrl(baseUrl, link.properties.hashed_token, 'signup', '/onboarding'))))
}
