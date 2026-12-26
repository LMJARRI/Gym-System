'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { platformErrorMessage } from '@/lib/platform'
import { TimezoneSelect } from '@/components/timezone-select'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function CreateGymDialog() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [currency, setCurrency] = useState('ARS')
  const [timezone, setTimezone] = useState('America/Argentina/Buenos_Aires')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    const { data, error } = await createClient().rpc('platform_create_gym', { p_name: name, p_timezone: timezone, p_currency: currency })
    setBusy(false)
    if (error || !data) {
      toast.error(platformErrorMessage(error?.message))
      return
    }
    toast.success('Gimnasio creado. Ahora invitá al dueño.')
    router.push(`/plataforma/${data}?nuevo=1`)
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" />
        Nuevo gimnasio
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nuevo gimnasio</DialogTitle>
            <DialogDescription>En el paso siguiente invitás al dueño, que después completa el resto de la configuración.</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="gym-name">Nombre</Label>
              <Input id="gym-name" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="gym-timezone">Zona horaria</Label>
              <TimezoneSelect id="gym-timezone" value={timezone} onChange={setTimezone} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="gym-currency">Moneda</Label>
              <Input id="gym-currency" required pattern="[A-Za-z]{3}" title="Tres letras, por ejemplo ARS" maxLength={3} value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={busy}>{busy ? 'Creando…' : 'Crear gimnasio'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
