import { Suspense } from 'react'
import { connection } from 'next/server'
import { requirePlatformAdmin } from '@/lib/session'
import { PlatformHeader } from '@/components/platform/platform-header'

async function PlatformShell({ children }: { children: React.ReactNode }) {
  await connection()
  const { profile, user } = await requirePlatformAdmin()
  return (
    <>
      <PlatformHeader userName={profile?.full_name || user.email || ''} hasGym={Boolean(profile?.gym_id)} />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 md:px-6">{children}</main>
    </>
  )
}

export default function PlatformLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Cargando…</p>}>
        <PlatformShell>{children}</PlatformShell>
      </Suspense>
    </div>
  )
}
