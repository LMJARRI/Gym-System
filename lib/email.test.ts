import assert from 'node:assert/strict'
import { test } from 'node:test'
import { emailEnabled, inviteEmail, renderEmail, sendEmail, signUpEmail } from './email.ts'

test('html is escaped, text is not', () => {
  const { html, text } = renderEmail(inviteEmail('https://g.app/x?a=1&b=2', '<b>Gym</b> & "Co"'))
  assert.equal(html.includes('<b>Gym'), false)
  assert.ok(html.includes('&lt;b&gt;Gym&lt;/b&gt; &amp; &quot;Co&quot;'))
  assert.ok(html.includes('href="https://g.app/x?a=1&amp;b=2"'))
  assert.ok(text.includes('https://g.app/x?a=1&b=2'))
})

test('nothing is sent until it is configured, and errors never throw', async (t) => {
  delete process.env.BREVO_API_KEY
  const calls: RequestInit[] = []
  let status = 201
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    calls.push(init)
    if (status === 0) throw new Error('red')
    return new Response('{}', { status })
  })
  t.mock.method(console, 'error', () => {})
  assert.equal(emailEnabled(), false)
  assert.equal(await sendEmail('a@x.com', signUpEmail('https://g.app')), false)
  assert.equal(calls.length, 0)
  Object.assign(process.env, { BREVO_API_KEY: 'k', EMAIL_FROM: 'from@x.com' })
  assert.equal(await sendEmail('a@x.com', signUpEmail('https://g.app')), true)
  assert.deepEqual(JSON.parse(String(calls[0].body)).to, [{ email: 'a@x.com' }])
  status = 401
  assert.equal(await sendEmail('a@x.com', signUpEmail('https://g.app')), false)
  status = 0
  assert.equal(await sendEmail('a@x.com', signUpEmail('https://g.app')), false)
})
