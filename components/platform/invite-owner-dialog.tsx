'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function InviteOwnerDialog({ gymId, initialOpen }: { gymId: string; initialOpen: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(initialOpen)
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [existingName, setExistingName] = useState<string | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const [emailed, setEmailed] = useState(false)
  const [busy, setBusy] = useState(false)

  function close() {
    setOpen(false)
    setFullName('')
    setEmail('')
    setExistingName(null)
    setLink(null)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const res = await fetch('/api/platform/owners', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gym_id: gymId, full_name: fullName, email, attach_existing: existingName !== null }),
      })
      const data = (await res.json().catch(() => ({}))) as { link?: string | null; emailed?: boolean; error?: string; existing_name?: string }
      if (data.existing_name) {
        setExistingName(data.existing_name)
        return
      }
      if (!res.ok) {
        toast.error(data.error ?? 'No se pudo invitar al dueño')
        return
      }
      router.refresh()
      if (data.link) {
        setLink(data.link)
        setEmailed(data.emailed === true)
      } else {
        toast.success('Listo: esa cuenta ahora es dueña del gimnasio')
        close()
      }
    } catch {
      toast.error('Sin conexión. Probá de nuevo.')
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      toast.success('Enlace copiado')
    } catch {
      toast.error('No se pudo copiar. Seleccioná el enlace y copialo a mano.')
    }
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>Invitar dueño</Button>
      <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invitar dueño</DialogTitle>
            <DialogDescription>
              Se genera un enlace de un solo uso para que elija su contraseña. Si ya lo invitaste y no entró, volvé a cargar su email para obtener un enlace nuevo.
            </DialogDescription>
          </DialogHeader>
          {link ? (
            <div className="flex flex-col gap-3">
              <Label htmlFor="owner-link">Enlace de invitación</Label>
              <Input id="owner-link" readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="font-mono text-xs" />
              <p role="status" className="text-sm">{emailed ? `Se lo enviamos por email a ${email}. También podés pasárselo vos.` : 'Pasale vos el enlace, por ejemplo por WhatsApp.'}</p>
              <p className="text-xs text-muted-foreground">Quien tenga este enlace entra como dueño. Compartilo solo con esa persona.</p>
              <DialogFooter>
                <Button onClick={copy}>Copiar enlace</Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={submit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="owner-name">Nombre y apellido</Label>
                <Input id="owner-name" required minLength={2} maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="owner-email">Email</Label>
                <Input
                  id="owner-email"
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="off"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value)
                    setExistingName(null)
                  }}
                />
              </div>
              {existingName !== null ? (
                <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm">
                  Ya hay una cuenta con ese email a nombre de <strong>{existingName}</strong>. Puede haberse creado sin verificar el email: confirmá con la persona que la cuenta es suya antes de hacerla dueña.
                </p>
              ) : null}
              <DialogFooter>
                <Button type="submit" disabled={busy}>
                  {busy ? 'Guardando…' : existingName !== null ? 'Es su cuenta, hacerla dueña' : 'Crear invitación'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
