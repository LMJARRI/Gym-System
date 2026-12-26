'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { platformErrorMessage, type GymStatus } from '@/lib/platform'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function GymStatusAction({ gymId, status }: { gymId: string; status: GymStatus }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  async function apply(next: GymStatus) {
    setBusy(true)
    const { error } = await createClient().rpc('platform_set_gym_status', { p_gym: gymId, p_status: next, p_reason: next === 'suspended' ? reason : null })
    setBusy(false)
    if (error) {
      toast.error(platformErrorMessage(error.message))
      return
    }
    toast.success(next === 'suspended' ? 'Gimnasio suspendido' : 'Gimnasio reactivado')
    setOpen(false)
    setReason('')
    router.refresh()
  }

  if (status === 'suspended') {
    return <Button disabled={busy} onClick={() => apply('active')}>{busy ? 'Reactivando…' : 'Reactivar'}</Button>
  }

  return (
    <>
      <Button variant="destructive" onClick={() => setOpen(true)}>Suspender</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Suspender gimnasio</DialogTitle>
            <DialogDescription>
              El dueño, el personal y los alumnos dejan de poder usar el sistema, incluido el ingreso con QR. No se borra nada y podés reactivarlo cuando quieras.
            </DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              apply('suspended')
            }}
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="suspend-reason">Motivo (solo lo ves vos)</Label>
              <Input id="suspend-reason" required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="submit" variant="destructive" disabled={busy}>{busy ? 'Suspendiendo…' : 'Suspender'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
