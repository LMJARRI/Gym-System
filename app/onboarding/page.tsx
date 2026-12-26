import { Suspense } from 'react'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import { getSession } from '@/lib/session'
import { AuthShell } from '@/components/auth-shell'
import { OnboardingForms } from '@/components/onboarding-forms'

export const metadata: Metadata = { title: 'Elegí tu gimnasio' }

async function GuardedOnboarding() {
  await connection()
  const session = await getSession()
  if (!session) redirect('/auth/login')
  if (session.profile?.gym_id) redirect('/app')
  const { data: selfService } = await session.supabase.rpc('self_service_enabled')
  return <OnboardingForms canCreate={selfService !== false} />
}

export default async function OnboardingPage() {
  return (
    <AuthShell title="Elegí tu gimnasio" description="Ingresá el código que te dio tu gimnasio.">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-muted" aria-hidden="true" />}>
        <GuardedOnboarding />
      </Suspense>
    </AuthShell>
  )
}
