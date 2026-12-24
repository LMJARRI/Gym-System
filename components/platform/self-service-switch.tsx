'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { platformErrorMessage } from '@/lib/platform'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'

export function SelfServiceSwitch({ initial }: { initial: boolean }) {
  const [enabled, setEnabled] = useState(initial)
  const [busy, setBusy] = useState(false)

  async function change(next: boolean) {
    setBusy(true)
    const { error } = await createClient().rpc('platform_set_self_service', { p_allow: next })
    setBusy(false)
    if (error) {
      toast.error(platformErrorMessage(error.message))
      return
    }
    setEnabled(next)
    toast.success(next ? 'Cualquiera puede crear su gimnasio' : 'Ahora solo vos podés crear gimnasios')
  }

  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border bg-card p-4">
      <div className="flex flex-col gap-1">
        <Label htmlFor="self-service">Alta libre de gimnasios</Label>
        <p className="text-sm text-muted-foreground">Si la apagás, solo vos podés crear gimnasios. Los alumnos se siguen uniendo con su código.</p>
      </div>
      <Switch id="self-service" checked={enabled} disabled={busy} onCheckedChange={change} />
    </div>
  )
}
