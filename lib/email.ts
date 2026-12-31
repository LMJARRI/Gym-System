// Outgoing email through Brevo's HTTP API. Server only.
// Without BREVO_API_KEY and EMAIL_FROM nothing is sent and the app works as before (links are shared by hand).

export const emailEnabled = () => Boolean(process.env.BREVO_API_KEY && process.env.EMAIL_FROM)

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export type EmailContent = { subject: string; paragraphs: string[]; action?: { label: string; url: string }; footer?: string }

export function renderEmail({ paragraphs, action, footer }: EmailContent): { html: string; text: string } {
  const p = (content: string, style = '') => `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;${style}">${escapeHtml(content)}</p>`
  const button = action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(action.url)}" style="display:inline-block;padding:12px 20px;border-radius:10px;background:#1d4ed8;color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none">${escapeHtml(action.label)}</a></p>` +
      `<p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:#555555">Si el botón no funciona, copiá este enlace en el navegador:<br><span style="word-break:break-all">${escapeHtml(action.url)}</span></p>`
    : ''
  return {
    html: `<!doctype html><html lang="es"><body style="margin:0;padding:24px;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;color:#111111"><div style="max-width:480px;margin:0 auto;padding:24px;border-radius:14px;background:#ffffff">${paragraphs.map((x) => p(x)).join('')}${button}${footer ? p(footer, 'font-size:13px;color:#555555') : ''}</div></body></html>`,
    text: [...paragraphs, action ? `${action.label}: ${action.url}` : '', footer ?? ''].filter(Boolean).join('\n\n'),
  }
}

/** Returns false (and logs why, without the recipient) when it couldn't be sent. Never throws. */
export async function sendEmail(to: string, content: EmailContent): Promise<boolean> {
  if (!emailEnabled()) return false
  const { html, text } = renderEmail(content)
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY!, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: process.env.EMAIL_FROM_NAME || 'Gym System', email: process.env.EMAIL_FROM },
        to: [{ email: to }],
        subject: content.subject,
        htmlContent: html,
        textContent: text,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    })
    if (res.ok) return true
    const body = (await res.json().catch(() => null)) as { code?: string; message?: string } | null
    console.error('[email] rejected:', res.status, body?.code, body?.message)
  } catch (e) {
    console.error('[email] failed:', e instanceof Error ? e.message : e)
  }
  return false
}

const IGNORE = 'Si no fuiste vos, ignorá este mensaje: no se hace ningún cambio.'

// Names typed by whoever fills a public form are left out: otherwise anybody could send their own text to any address.
export const signUpEmail = (url: string): EmailContent => ({
  subject: 'Confirmá tu email',
  paragraphs: ['Falta un paso para crear tu cuenta en Gym System: confirmar que este email es tuyo.'],
  action: { label: 'Confirmar mi email', url },
  footer: IGNORE,
})

export const alreadyRegisteredEmail = (loginUrl: string): EmailContent => ({
  subject: 'Ya tenés una cuenta en Gym System',
  paragraphs: ['Alguien intentó registrarse con este email, pero ya tiene una cuenta. Si fuiste vos, ingresá con tu contraseña. Si no la recordás, podés cambiarla desde “¿Olvidaste tu contraseña?”.'],
  action: { label: 'Ingresar', url: loginUrl },
  footer: IGNORE,
})

export const recoveryEmail = (url: string): EmailContent => ({
  subject: 'Cambiá tu contraseña',
  paragraphs: ['Recibimos un pedido para cambiar la contraseña de tu cuenta de Gym System.'],
  action: { label: 'Elegir una contraseña nueva', url },
  footer: IGNORE,
})

export const inviteEmail = (url: string, gymName: string): EmailContent => ({
  subject: `Te invitaron a ${gymName}`,
  paragraphs: [`${gymName} te creó una cuenta en Gym System. Elegí tu contraseña para empezar a usarla.`],
  action: { label: 'Aceptar la invitación', url },
  footer: 'El enlace es personal y sirve una sola vez. Si no conocés este gimnasio, ignorá el mensaje.',
})

export const noticeEmail = (notice: { title: string; body: string | null; gym_name: string }, url: string): EmailContent => ({
  subject: `${notice.title} · ${notice.gym_name}`,
  paragraphs: [`${notice.title} en ${notice.gym_name}.`, ...(notice.body ? [notice.body] : [])],
  action: { label: 'Ver mi membresía', url },
  footer: 'Recibís este aviso porque sos alumno del gimnasio.',
})
