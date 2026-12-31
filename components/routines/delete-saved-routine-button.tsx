'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { rpcErrorMessage } from '@/lib/domain'
import { Button } from '@/components/ui/button'

export function DeleteSavedRoutineButton({ id, name }: { id: string; name: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  async function remove() {
    if (!window.confirm(`¿Eliminar “${name}”? Los alumnos que ya la tienen conservan su copia.`)) return
    setBusy(true)
    const { error } = await createClient().rpc('delete_routine_template', { p_template: id })
    setBusy(false)
    if (error) return toast.error(rpcErrorMessage(error, 'No se pudo eliminar'))
    toast.success('Rutina guardada eliminada')
    router.push('/app/rutinas/guardadas')
    router.refresh()
  }

  return (
    <Button variant="outline" onClick={remove} disabled={busy}>
      {busy ? 'Eliminando…' : 'Eliminar'}
    </Button>
  )
}
