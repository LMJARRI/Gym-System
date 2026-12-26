import type { Metadata } from 'next'
import Link from 'next/link'
import { AuthShell } from '@/components/auth-shell'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Gimnasio suspendido' }

export default function SuspendedGymPage() {
  return (
    <AuthShell
      title="El gimnasio está suspendido"
      description="El acceso de tu gimnasio al sistema está pausado. Los datos se conservan. Si sos el dueño, contactá al administrador del sistema para reactivarlo."
    >
      <Button variant="outline" nativeButton={false} render={<Link href="/auth/login" />}>
        Volver al inicio de sesión
      </Button>
    </AuthShell>
  )
}
