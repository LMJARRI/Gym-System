import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { AuthShell } from '@/components/auth-shell'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Continuar', referrer: 'no-referrer' }

const COPY: Record<string, { title: string; description: string; button: string }> = {
  signup: { title: 'Confirmá tu email', description: 'Tocá el botón para activar tu cuenta.', button: 'Confirmar y entrar' },
  invite: { title: 'Te damos la bienvenida', description: 'Tu gimnasio ya creó tu cuenta. En el paso siguiente elegís tu contraseña.', button: 'Aceptar la invitación' },
  recovery: { title: 'Cambiá tu contraseña', description: 'En el paso siguiente elegís la contraseña nueva.', button: 'Continuar' },
}

// The link works once. Chat apps and mail scanners open links to preview them, so opening it must not use it up:
// it's only spent when the person presses the button.
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<{ token_hash?: string; type?: string; next?: string }> }) {
  const { token_hash: tokenHash, type, next } = await searchParams
  if (typeof tokenHash !== 'string' || !tokenHash || typeof type !== 'string') redirect('/auth/error')
  const copy = COPY[type] ?? COPY.recovery

  return (
    <AuthShell title={copy.title} description={copy.description}>
      <form action="/auth/confirm/verify" method="post">
        <input type="hidden" name="token_hash" value={tokenHash} />
        <input type="hidden" name="type" value={type} />
        <input type="hidden" name="next" value={typeof next === 'string' ? next : ''} />
        <Button type="submit" size="lg" className="h-10 w-full">
          {copy.button}
        </Button>
      </form>
    </AuthShell>
  )
}
