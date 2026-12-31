import type { EmailOtpType } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { safeNext } from '@/lib/auth-links'
import { createClient } from '@/lib/supabase/server'

const ALLOWED_TYPES: EmailOtpType[] = ['signup', 'invite', 'recovery', 'magiclink', 'email']

/** Spends the one-time token and signs the person in. Reached from the button in /auth/confirm. */
export async function POST(request: NextRequest) {
  const { origin } = request.nextUrl
  const form = await request.formData().catch(() => null)
  const tokenHash = form?.get('token_hash')
  const type = ALLOWED_TYPES.find((t) => t === form?.get('type'))

  if (typeof tokenHash === 'string' && tokenHash && type) {
    const supabase = await createClient()
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash })
    // 303: the browser must follow with GET.
    if (!error) return NextResponse.redirect(`${origin}${safeNext(form?.get('next'))}`, 303)
  }
  return NextResponse.redirect(`${origin}/auth/error`, 303)
}
