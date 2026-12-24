'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { LogOut } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { BrandMark } from '@/components/brand-mark'
import { Button } from '@/components/ui/button'

export function PlatformHeader({ userName, hasGym }: { userName: string; hasGym: boolean }) {
  const router = useRouter()

  async function signOut() {
    await createClient().auth.signOut()
    router.replace('/auth/login')
    router.refresh()
  }

  return (
    <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 md:px-6">
        <Link href="/plataforma" className="flex min-w-0 items-center gap-3">
          <BrandMark label={null} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-bold">Plataforma</span>
            <span className="truncate text-xs text-muted-foreground">{userName}</span>
          </span>
        </Link>
        <div className="flex items-center gap-1">
          {hasGym ? (
            <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/app" />}>
              Mi gimnasio
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" onClick={signOut}>
            <LogOut aria-hidden="true" />
            <span className="sr-only md:not-sr-only">Salir</span>
          </Button>
        </div>
      </div>
    </header>
  )
}
