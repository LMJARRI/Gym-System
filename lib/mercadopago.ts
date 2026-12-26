import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto'

export const MP_API = 'https://api.mercadopago.com'

export type MpPayment = {
  id: number | string
  status: string
  external_reference: string | null
  transaction_amount: number
  currency_id: string
  collector_id?: number | string | null
  live_mode?: boolean
}

/** Amounts are compared in cents so 1500.1 and "1500.10" match. */
export function amountsMatch(a: number | string, b: number | string): boolean {
  return Math.round(Number(a) * 100) === Math.round(Number(b) * 100)
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v)

/**
 * Verifies the `x-signature` header of a Mercado Pago webhook.
 * Template: `id:<data.id>;request-id:<x-request-id>;ts:<ts>;` signed with HMAC-SHA256 (hex) using the webhook secret.
 */
export function verifyMpSignature(opts: {
  secret: string
  signatureHeader: string | null
  requestId: string | null
  dataId: string | null
}): boolean {
  const { secret, signatureHeader, requestId, dataId } = opts
  if (!signatureHeader) return false
  const parts = Object.fromEntries(
    signatureHeader.split(',').map((p) => {
      const i = p.indexOf('=')
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()]
    }),
  ) as Record<string, string>
  const ts = parts.ts
  const v1 = parts.v1
  if (!ts || !v1) return false

  let manifest = ''
  if (dataId) manifest += `id:${/^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId};`
  if (requestId) manifest += `request-id:${requestId};`
  manifest += `ts:${ts};`

  const expected = createHmac('sha256', secret).update(manifest).digest('hex')
  const a = Buffer.from(expected)
  const b = Buffer.from(v1)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Public site URL used for return URLs and the webhook. Mercado Pago cannot reach localhost. */
export function siteUrl(fallbackOrigin: string): string {
  // In production Vercel tells us the public domain, so NEXT_PUBLIC_SITE_URL is only needed elsewhere.
  const vercel = process.env.VERCEL_ENV === 'production' ? process.env.VERCEL_PROJECT_PRODUCTION_URL : undefined
  return (process.env.NEXT_PUBLIC_SITE_URL || (vercel ? `https://${vercel}` : '') || fallbackOrigin).replace(/\/+$/, '')
}

export function isPublicUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && !['localhost', '127.0.0.1', '0.0.0.0'].includes(u.hostname)
  } catch {
    return false
  }
}

export function buildPreference(input: {
  paymentId: string
  title: string
  amount: number
  currency: string
  gymName: string
  baseUrl: string
  expiresAt: Date
}) {
  const { paymentId, title, amount, currency, gymName, baseUrl, expiresAt } = input
  const pref: Record<string, unknown> = {
    items: [{ id: paymentId, title: title.slice(0, 120), quantity: 1, unit_price: Number(amount.toFixed(2)), currency_id: currency }],
    external_reference: paymentId,
    expires: true,
    expiration_date_to: expiresAt.toISOString().replace('Z', '+00:00'),
    statement_descriptor: gymName.replace(/[^\w ]/g, '').slice(0, 22) || 'GYM',
    back_urls: {
      success: `${baseUrl}/app/alumno/pagos?mp=success`,
      pending: `${baseUrl}/app/alumno/pagos?mp=pending`,
      failure: `${baseUrl}/app/alumno/pagos?mp=failure`,
    },
  }
  // Only on a public HTTPS site: Mercado Pago rejects auto_return / notification_url pointing at localhost.
  if (isPublicUrl(baseUrl)) {
    pref.auto_return = 'approved'
    pref.notification_url = `${baseUrl}/api/mercadopago/webhook?pago=${paymentId}&source_news=webhooks`
  }
  return pref
}

// ---------------------------------------------------------------------------
// Linking each gym's own account (OAuth, authorization code + PKCE)
// ---------------------------------------------------------------------------
export type MpAppConfig = { clientId: string; clientSecret: string; testMode: boolean }

/** The platform's Mercado Pago application. Null unless MP_ENABLED=true and it is configured: only bank transfer is offered. */
export function mpAppConfig(): MpAppConfig | null {
  const clientId = process.env.MP_CLIENT_ID
  const clientSecret = process.env.MP_CLIENT_SECRET
  if (process.env.MP_ENABLED !== 'true' || !clientId || !clientSecret) return null
  // Test mode unless it is switched off explicitly, so nobody charges real money by accident.
  return { clientId, clientSecret, testMode: process.env.MP_TEST_MODE !== 'false' }
}

export const redirectUri = (baseUrl: string) => `${baseUrl}/api/mercadopago/callback`

export function newOAuthAttempt() {
  const state = randomBytes(24).toString('base64url')
  const verifier = randomBytes(48).toString('base64url')
  return { state, verifier }
}

export function authorizationUrl(input: { clientId: string; state: string; verifier: string; baseUrl: string }): string {
  const url = new URL('https://auth.mercadopago.com/authorization')
  url.search = new URLSearchParams({
    client_id: input.clientId,
    response_type: 'code',
    platform_id: 'mp',
    state: input.state,
    redirect_uri: redirectUri(input.baseUrl),
    code_challenge: createHash('sha256').update(input.verifier).digest('base64url'),
    code_challenge_method: 'S256',
  }).toString()
  return url.toString()
}

const tokenKey = (secret: string) => Buffer.from(hkdfSync('sha256', secret, 'gym-system', 'mp-tokens-v1', 32))

/** AES-256-GCM bound to the gym: a token copied to another gym's row can't be decrypted. */
export function encryptToken(token: string, secret: string, gymId: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', tokenKey(secret), iv)
  cipher.setAAD(Buffer.from(gymId))
  const data = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64url')).join('.')
}

/** Null when it can't be decrypted, for example because MP_CLIENT_SECRET was replaced. */
export function decryptToken(value: string, secret: string, gymId: string): string | null {
  try {
    const [iv, tag, data] = value.split('.').map((p) => Buffer.from(p, 'base64url'))
    const decipher = createDecipheriv('aes-256-gcm', tokenKey(secret), iv, { authTagLength: 16 })
    decipher.setAAD(Buffer.from(gymId))
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
  } catch {
    return null
  }
}

/** The payment must have been collected by the account linked to the gym, and test payments never count for a real account. */
export function collectedBy(mp: MpPayment, account: { mp_user_id: string; live_mode: boolean }): boolean {
  if (String(mp.collector_id ?? '') !== account.mp_user_id) return false
  return !(account.live_mode && mp.live_mode === false)
}

/** Test accounts only work while the system is in test mode. */
export function canPayOnline(account: { connected?: boolean; live_mode?: boolean } | null): boolean {
  const config = mpAppConfig()
  return config !== null && account?.connected === true && (config.testMode || account.live_mode === true)
}
