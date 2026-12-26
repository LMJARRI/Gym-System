import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { MP_API, amountsMatch, collectedBy, isUuid, mpAppConfig, verifyMpSignature, type MpPayment } from '@/lib/mercadopago'
import { flagRelink, loadGymAccount, loadGymAccountsByMpUser, type GymMpAccount } from '@/lib/mercadopago-accounts'

/**
 * Mercado Pago notifications. The notification body is NEVER trusted: we only take the payment id from it,
 * fetch the real payment from Mercado Pago with the gym's own token, and cross-check that it was collected by that gym's
 * account, plus reference, amount and currency against our own database before crediting anything. Crediting is atomic and idempotent (system_apply_mp_payment).
 * 200 = handled/ignored (don't retry). 5xx = temporary problem (Mercado Pago retries).
 */
export async function POST(request: NextRequest) {
  if (!mpAppConfig()) return NextResponse.json({ error: 'not_configured' }, { status: 503 })

  const body = (await request.json().catch(() => null)) as { type?: string; topic?: string; user_id?: string | number; data?: { id?: string | number } } | null
  const sp = request.nextUrl.searchParams
  const type = body?.type ?? body?.topic ?? sp.get('type') ?? sp.get('topic')
  const rawId = sp.get('data.id') ?? (body?.data?.id != null ? String(body.data.id) : null) ?? sp.get('id')

  const secret = process.env.MP_WEBHOOK_SECRET
  if (secret) {
    const ok = verifyMpSignature({
      secret,
      signatureHeader: request.headers.get('x-signature'),
      requestId: request.headers.get('x-request-id'),
      dataId: sp.get('data.id') ?? rawId,
    })
    if (!ok) return NextResponse.json({ error: 'invalid_signature' }, { status: 401 })
  }

  if (type !== 'payment' || !rawId || !/^\d{1,20}$/.test(rawId)) return NextResponse.json({ ok: true, ignored: true })

  // Our own links carry the payment id (?pago=); notifications configured in the app carry the seller's user_id.
  // Either one only selects whose token to ask with: what gets credited is checked below.
  const admin = createAdminClient()
  const candidates: GymMpAccount[] = []
  const hinted = sp.get('pago')
  if (isUuid(hinted)) {
    const { data, error } = await admin.from('payments').select('gym_id').eq('id', hinted).maybeSingle<{ gym_id: string }>()
    if (error) return NextResponse.json({ error: 'database' }, { status: 500 })
    const account = data ? await loadGymAccount(admin, data.gym_id) : null
    if (account) candidates.push(account)
  } else if (body?.user_id != null && /^\d{1,20}$/.test(String(body.user_id))) {
    candidates.push(...(await loadGymAccountsByMpUser(admin, String(body.user_id))))
  }
  if (candidates.length === 0) return NextResponse.json({ ok: true, ignored: 'unknown_account' })

  const res = await fetch(`${MP_API}/v1/payments/${rawId}`, { headers: { Authorization: `Bearer ${candidates[0].accessToken}` }, cache: 'no-store' })
  if (res.status === 404) return NextResponse.json({ ok: true, ignored: 'unknown_payment' })
  if (res.status === 401) await flagRelink(admin, candidates[0])
  if (!res.ok) {
    console.error('[mp/webhook] fetch payment failed:', res.status)
    return NextResponse.json({ error: 'upstream' }, { status: 502 })
  }
  const mp = (await res.json()) as MpPayment
  if (!isUuid(mp.external_reference)) return NextResponse.json({ ok: true, ignored: 'no_reference' })

  const { data: row } = await admin
    .from('payments')
    .select('id, amount, gym_id, method')
    .eq('id', mp.external_reference)
    .maybeSingle<{ id: string; amount: number; gym_id: string; method: string }>()
  if (!row || row.method !== 'mercadopago') return NextResponse.json({ ok: true, ignored: 'unknown_reference' })

  // One Mercado Pago account may be linked to several gyms (branches): use the one the payment belongs to.
  const account = candidates.find((a) => a.gym_id === row.gym_id)
  if (!account || !collectedBy(mp, account)) {
    console.error('[mp/webhook] payment not collected by the gym account', row.id)
    return NextResponse.json({ ok: true, ignored: 'wrong_account' })
  }

  const { data: gym } = await admin.from('gyms').select('currency').eq('id', row.gym_id).maybeSingle<{ currency: string }>()
  if (mp.status === 'approved' && (!amountsMatch(mp.transaction_amount, row.amount) || mp.currency_id !== gym?.currency)) {
    console.error('[mp/webhook] amount/currency mismatch for payment', row.id, mp.transaction_amount, mp.currency_id)
    return NextResponse.json({ ok: true, ignored: 'mismatch' })
  }

  const { data: outcome, error } = await admin.rpc('system_apply_mp_payment', {
    p_payment: row.id,
    p_mp_payment_id: String(mp.id),
    p_status: mp.status,
    p_amount: mp.transaction_amount,
  })
  if (error) {
    console.error('[mp/webhook] apply failed:', error.code, error.message)
    return NextResponse.json({ error: 'apply_failed' }, { status: 500 })
  }
  return NextResponse.json({ ok: true, outcome })
}

// Legacy IPN style notifications arrive as POST too; health checks may use GET.
export async function GET() {
  return NextResponse.json({ ok: true })
}
