import { NextResponse, type NextRequest } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { refreshExpiringAccounts } from '@/lib/mercadopago-accounts'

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
  return NextResponse.json({ ok: true, processed: data, mercadopago })
}
