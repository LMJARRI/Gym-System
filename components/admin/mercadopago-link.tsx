'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { formatDateTime } from '@/lib/format'
import { SectionTitle } from '@/components/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

export type MpAccountInfo = {
  connected: boolean
  needs_relink?: boolean
  live_mode?: boolean
  mp_user_id?: string
  nickname?: string | null
  connected_at?: string
}

const RESULT: Record<string, string> = {
  cancelado: 'No se vinculó la cuenta: la autorización se canceló en Mercado Pago.',
  error: 'No se pudo vincular la cuenta. Probá de nuevo.',
}

export function MercadoPagoLink({
  account,
  configured,
  testMode,
  result,
  timeZone,
}: {
  account: MpAccountInfo
  configured: boolean
  testMode: boolean
  result?: string
  timeZone: string
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const linked = account.connected || account.needs_relink === true

  async function link() {
    setBusy(true)
    try {
      const res = await fetch('/api/mercadopago/account', { method: 'POST' })
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string }
      if (res.ok && data.url) {
        window.location.assign(data.url)
        return
      }
      toast.error(data.error ?? 'No se pudo iniciar la vinculación.')
    } catch {
      toast.error('Sin conexión. Probá de nuevo.')
    }
    setBusy(false)
  }

  async function unlink() {
    setBusy(true)
    const res = await fetch('/api/mercadopago/account', { method: 'DELETE' }).catch(() => null)
    setBusy(false)
    if (!res?.ok) {
      toast.error('No se pudo desvincular la cuenta.')
      return
    }
    setConfirming(false)
    toast.success('Cuenta desvinculada')
    router.replace('/app/gestion')
    router.refresh()
  }

  return (
    <section aria-labelledby="mp-title" className="flex flex-col gap-3">
      <SectionTitle id="mp-title">Mercado Pago</SectionTitle>
      <div className="flex flex-col gap-4 rounded-2xl border bg-card p-5">
        {result && RESULT[result] && !account.connected ? (
          <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm">
            {RESULT[result]}
          </p>
        ) : null}

        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            {linked ? (
              <>
                <span className="flex flex-wrap items-center gap-2 font-semibold">
                  {account.nickname || `Cuenta ${account.mp_user_id}`}
                  {account.needs_relink ? <Badge variant="destructive">Hay que volver a vincularla</Badge> : <Badge variant="secondary">Vinculada</Badge>}
                  {account.connected && account.live_mode === false ? <Badge variant="outline">Prueba</Badge> : null}
                </span>
                <span className="text-sm text-muted-foreground">
                  {account.needs_relink
                    ? account.live_mode === false && !testMode
                      ? 'Esta cuenta se vinculó en modo prueba. Vinculala de nuevo para cobrar de verdad.'
                      : 'Mercado Pago dejó de aceptar la conexión. Tus alumnos no pueden pagar online hasta que la vincules de nuevo.'
                    : account.live_mode === false
                      ? 'Los pagos de tus alumnos son simulados: no se cobra dinero real.'
                      : 'Los pagos online de tus alumnos llegan directo a esta cuenta.'}
                </span>
                {account.connected_at ? <span className="text-xs text-muted-foreground">Vinculada el {formatDateTime(account.connected_at, timeZone)}</span> : null}
              </>
            ) : (
              <p className="text-sm leading-relaxed text-muted-foreground">
                {configured
                  ? 'Vinculá la cuenta de Mercado Pago del gimnasio para que tus alumnos paguen online. El dinero llega directo a tu cuenta y la membresía se acredita sola.'
                  : 'El pago online todavía no está habilitado en el sistema. Mientras tanto, tus alumnos pueden pagar por transferencia.'}
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {configured && !account.connected ? (
              <Button onClick={link} disabled={busy}>
                {busy ? 'Abriendo Mercado Pago…' : linked ? 'Volver a vincular' : 'Vincular Mercado Pago'}
              </Button>
            ) : null}
            {linked ? (
              <Button variant="outline" onClick={() => setConfirming(true)} disabled={busy}>
                Desvincular
              </Button>
            ) : null}
          </div>
        </div>
        {configured && testMode && !linked ? <p className="text-xs text-muted-foreground">El sistema está en modo prueba: no se cobra dinero real.</p> : null}
      </div>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Desvincular Mercado Pago</DialogTitle>
            <DialogDescription>
              Tus alumnos dejan de poder pagar online. Los pagos ya acreditados no cambian, pero si alguien está pagando en este momento, o si después se reembolsa un pago, vas a tener que registrarlo a mano.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={unlink} disabled={busy}>
              {busy ? 'Desvinculando…' : 'Desvincular'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
