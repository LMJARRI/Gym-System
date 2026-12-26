import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import {
  amountsMatch,
  authorizationUrl,
  buildPreference,
  collectedBy,
  decryptToken,
  encryptToken,
  canPayOnline,
  isPublicUrl,
  isUuid,
  newOAuthAttempt,
  verifyMpSignature,
} from './mercadopago.ts'

const sign = (secret: string, manifest: string) => createHmac('sha256', secret).update(manifest).digest('hex')

test('valid signature is accepted, tampered ones are rejected', () => {
  const secret = 's3cret'
  const v1 = sign(secret, 'id:123456;request-id:req-1;ts:1700000000;')
  const ok = { secret, signatureHeader: `ts=1700000000,v1=${v1}`, requestId: 'req-1', dataId: '123456' }
  assert.equal(verifyMpSignature(ok), true)
  assert.equal(verifyMpSignature({ ...ok, dataId: '999999' }), false)
  assert.equal(verifyMpSignature({ ...ok, requestId: 'req-2' }), false)
  assert.equal(verifyMpSignature({ ...ok, secret: 'otro' }), false)
  assert.equal(verifyMpSignature({ ...ok, signatureHeader: null }), false)
  assert.equal(verifyMpSignature({ ...ok, signatureHeader: 'basura' }), false)
  assert.equal(verifyMpSignature({ ...ok, signatureHeader: `ts=1700000000,v1=${v1.slice(0, 10)}` }), false)
})

test('alphanumeric data.id is lowercased in the manifest, as Mercado Pago does', () => {
  const secret = 'k'
  const v1 = sign(secret, 'id:abc123;request-id:r;ts:5;')
  assert.equal(verifyMpSignature({ secret, signatureHeader: `ts=5,v1=${v1}`, requestId: 'r', dataId: 'ABC123' }), true)
})

test('amountsMatch compares in cents', () => {
  assert.equal(amountsMatch(1500.1, '1500.10'), true)
  assert.equal(amountsMatch(1500, 1500.01), false)
  assert.equal(amountsMatch('0.1', 0.1), true)
})

test('isUuid and isPublicUrl', () => {
  assert.equal(isUuid('3f2b8c1e-9a4d-4e7b-8f10-2c5d6e7f8a9b'), true)
  assert.equal(isUuid("1' or '1'='1"), false)
  assert.equal(isPublicUrl('https://gym.vercel.app'), true)
  assert.equal(isPublicUrl('http://localhost:3000'), false)
  assert.equal(isPublicUrl('https://localhost'), false)
})

test('preference uses the database amount, our payment id and only adds webhook on public https', () => {
  const base = { paymentId: 'p1', title: 'Plan Mensual', amount: 15000, currency: 'ARS', gymName: 'Gym & Co.', expiresAt: new Date('2026-12-25T12:00:00Z') }
  const prod = buildPreference({ ...base, baseUrl: 'https://gym.example.com' }) as {
    external_reference: string
    items: Array<{ unit_price: number; currency_id: string }>
    notification_url: string
    auto_return: string
    statement_descriptor: string
    expiration_date_to: string
  }
  assert.equal(prod.external_reference, 'p1')
  assert.equal(prod.items[0].unit_price, 15000)
  assert.equal(prod.items[0].currency_id, 'ARS')
  assert.equal(prod.notification_url, 'https://gym.example.com/api/mercadopago/webhook?pago=p1&source_news=webhooks')
  assert.equal(prod.expiration_date_to, '2026-12-25T12:00:00.000+00:00')
  assert.equal(prod.auto_return, 'approved')
  assert.equal(prod.statement_descriptor, 'Gym  Co')
  const dev = buildPreference({ ...base, baseUrl: 'http://localhost:3000' }) as {
    notification_url?: string
    auto_return?: string
  }
  assert.equal(dev.notification_url, undefined)
  assert.equal(dev.auto_return, undefined)
})

test('tokens are encrypted per gym and with the app secret', () => {
  const enc = encryptToken('APP_USR-123', 'secret', 'gym-1')
  assert.equal(enc.includes('APP_USR'), false)
  assert.equal(decryptToken(enc, 'secret', 'gym-1'), 'APP_USR-123')
  assert.equal(decryptToken(enc, 'secret', 'gym-2'), null)
  assert.equal(decryptToken(enc, 'otro', 'gym-1'), null)
  assert.equal(decryptToken('basura', 'secret', 'gym-1'), null)
})

test('authorization url carries state and challenge but never the verifier', () => {
  const { state, verifier } = newOAuthAttempt()
  assert.ok(verifier.length >= 43 && verifier.length <= 128)
  const url = new URL(authorizationUrl({ clientId: '1', state, verifier, baseUrl: 'https://gym.example.com' }))
  assert.equal(url.searchParams.get('state'), state)
  assert.equal(url.searchParams.get('redirect_uri'), 'https://gym.example.com/api/mercadopago/callback')
  assert.equal(url.searchParams.get('code_challenge')?.length, 43)
  assert.equal(url.toString().includes(verifier), false)
})

test('a payment only counts for the account that collected it', () => {
  const mp = { id: 1, status: 'approved', external_reference: 'x', transaction_amount: 1, currency_id: 'ARS', collector_id: 111, live_mode: true }
  assert.equal(collectedBy(mp, { mp_user_id: '111', live_mode: true }), true)
  assert.equal(collectedBy(mp, { mp_user_id: '222', live_mode: true }), false)
  assert.equal(collectedBy({ ...mp, collector_id: undefined }, { mp_user_id: '111', live_mode: true }), false)
  assert.equal(collectedBy({ ...mp, live_mode: false }, { mp_user_id: '111', live_mode: true }), false)
  assert.equal(collectedBy({ ...mp, live_mode: false }, { mp_user_id: '111', live_mode: false }), true)
})

test('online payment stays off unless it is enabled explicitly', () => {
  const account = { connected: true, live_mode: true }
  Object.assign(process.env, { MP_CLIENT_ID: '1', MP_CLIENT_SECRET: 's' })
  delete process.env.MP_ENABLED
  assert.equal(canPayOnline(account), false)
  process.env.MP_ENABLED = 'true'
  assert.equal(canPayOnline(account), true)
  assert.equal(canPayOnline({ connected: false }), false)
})
