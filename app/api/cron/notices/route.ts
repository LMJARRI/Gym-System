import { NextResponse, type NextRequest } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { refreshExpiringAccounts } from '@/lib/mercadopago-accounts'
import { emailEnabled, noticeEmail, sendEmail } from '@/lib/email'
import { siteUrl } from '@/lib/mercadopago'

export const maxDuration = 60
// Leaves room in the provider's daily quota (300 on Brevo's free plan) for sign-ups, invitations and password changes.
const MAX_NOTICE_EMAILS = 150

function validSecret(header: string | null): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret || !header) return false
  const expected = Buffer.from(`Bearer ${secret}`)
  const received = Buffer.from(header)
  return expected.length === received.length && timingSafeEqual(expected, received)
}

/**
 * Daily job (see vercel.json). Vercel Cron sends `Authorization: Bearer $CRON_SECRET`.
 * run_membership_notices is idempotent (dedupe keys), so a retried run never repeats a notice.
 */
export async function GET(request: NextRequest) {
  if (!validSecret(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }
  const admin = createAdminClient()
  // Independent from the notices: a Mercado Pago problem must not stop them.
  const mercadopago = await refreshExpiringAccounts(admin).catch((e: unknown) => {
    console.error('[cron/mercadopago] failed:', e instanceof Error ? e.message : e)
    return null
  })
  const { data, error } = await admin.rpc('run_membership_notices')
  if (error) {
    console.error('[cron/notices] failed:', error.code, error.message)
    return NextResponse.json({ error: 'failed' }, { status: 500 })
  }
  const emails = await emailNotices(admin, siteUrl(request.nextUrl.origin))
  return NextResponse.json({ ok: true, processed: data, emails, mercadopago })
}


type Notice = { id: string; email: string; title: string; body: string | null; link: string | null; gym_name: string }

/** Students get their expiry notices by email too. What can't be sent goes back to the queue for the next day. */
async function emailNotices(admin: ReturnType<typeof createAdminClient>, baseUrl: string) {
  if (!emailEnabled()) return null
  const { data, error } = await admin.rpc('system_claim_notice_emails', { p_limit: MAX_NOTICE_EMAILS })
  if (error) {
    console.error('[cron/emails] claim failed:', error.code, error.message)
    return null
  }
  const notices = (data ?? []) as Notice[]
  const failed: string[] = []
  for (let i = 0; i < notices.length; i += 5) {
    await Promise.all(
      notices.slice(i, i + 5).map(async (n) => {
        if (!(await sendEmail(n.email, noticeEmail(n, `${baseUrl}${n.link ?? '/app'}`)))) failed.push(n.id)
      }),
    )
  }
  if (failed.length > 0) {
    const { error: releaseError } = await admin.rpc('system_release_notice_emails', { p_ids: failed })
    if (releaseError) console.error('[cron/emails] release failed:', releaseError.code, releaseError.message)
  }
  return { sent: notices.length - failed.length, failed: failed.length }
}
