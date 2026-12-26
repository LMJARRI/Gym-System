'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { platformErrorMessage, type PlatformGym } from '@/lib/platform'
import { SectionTitle } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

function Field({ name, label, ...props }: { name: string; label: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`gym-${name}`}>{label}</Label>
      <Input id={`gym-${name}`} name={name} className="h-10" {...props} />
    </div>
  )
}

export function GymEditForm({ gym }: { gym: PlatformGym }) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const values = Object.fromEntries(new FormData(e.currentTarget))
    setSaving(true)
    const { error } = await createClient().rpc('platform_update_gym', { p_gym: gym.id, p: values })
    setSaving(false)
    if (error) {
      toast.error(platformErrorMessage(error.message))
      return
    }
    toast.success('Cambios guardados')
    router.refresh()
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-6 rounded-2xl border bg-card p-5">
      <SectionTitle>Abono al sistema</SectionTitle>
      <div className="grid gap-4 md:grid-cols-4">
        <Field name="plan_name" label="Plan" maxLength={80} placeholder="Ej.: Básico" defaultValue={gym.plan_name ?? ''} />
        <Field name="monthly_fee" label="Precio por mes" type="number" min={0} step="0.01" defaultValue={gym.monthly_fee ?? ''} />
        <Field name="fee_currency" label="Moneda del abono" required maxLength={3} pattern="[A-Za-z]{3}" title="Tres letras, por ejemplo ARS" defaultValue={gym.fee_currency} />
        <Field name="paid_until" label="Pago hasta" type="date" defaultValue={gym.paid_until ?? ''} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="gym-notes">Notas (solo las ves vos)</Label>
        <Textarea id="gym-notes" name="notes" maxLength={2000} defaultValue={gym.notes ?? ''} />
      </div>

      <SectionTitle>Datos del gimnasio</SectionTitle>
      <div className="grid gap-4 md:grid-cols-2">
        <Field name="name" label="Nombre" required minLength={2} maxLength={120} defaultValue={gym.name} />
        <Field name="contact_email" label="Email de contacto" type="email" maxLength={254} defaultValue={gym.contact_email ?? ''} />
        <Field name="phone" label="Teléfono" maxLength={40} defaultValue={gym.phone ?? ''} />
        <Field name="address" label="Dirección" maxLength={200} defaultValue={gym.address ?? ''} />
      </div>
      <Button type="submit" size="lg" className="self-start" disabled={saving}>{saving ? 'Guardando…' : 'Guardar cambios'}</Button>
    </form>
  )
}
