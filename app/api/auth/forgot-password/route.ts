import { NextResponse, type NextRequest } from 'next/server'
import { confirmUrl } from '@/lib/auth-links'
import { emailEnabled, recoveryEmail, sendEmail } from '@/lib/email'
import { siteUrl } from '@/lib/mercadopago'
import { clientIp, isRateLimited } from '@/lib/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

const NO_STORE = { 'Cache-Control': 'no-store' }

/** Same answer whether or not the email exists, so this endpoint can't be used to probe accounts. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { email?: unknown } | null
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase().slice(0, 254) : ''
  if (isRateLimited(`forgot:${clientIp(request.headers)}`, 5) || isRateLimited(`forgot:${email}`, 3)) {
    return NextResponse.json({ error: 'rate_limited' }, { status: 429, headers: NO_STORE })
  }
  const baseUrl = siteUrl(request.nextUrl.origin)

  if (emailEnabled()) {
    const { data, error } = await createAdminClient().auth.admin.generateLink({ type: 'recovery', email })
    if (data?.properties) await sendEmail(email, recoveryEmail(confirmUrl(baseUrl, data.properties.hashed_token, 'recovery', '/auth/reset-password')))
    else if (error?.code !== 'user_not_found') console.error('[forgot-password] generateLink failed:', error?.code, error?.message)
  } else {
    const supabase = await createClient()
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${baseUrl}/auth/callback?next=/auth/reset-password` })
    if (error) console.error('[forgot-password] failed:', error.code, error.message)
  }
  return NextResponse.json({ ok: true }, { headers: NO_STORE })
}
