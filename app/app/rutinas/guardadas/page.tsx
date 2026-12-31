import type { Metadata } from 'next'
import Link from 'next/link'
import { Plus } from 'lucide-react'
import { requireMember } from '@/lib/session'
import { loadSavedRoutines } from '@/lib/routines'
import { EmptyState, PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Rutinas guardadas' }

export default async function SavedRoutinesPage() {
  const { supabase, gym } = await requireMember(['owner', 'teacher'])
  const routines = await loadSavedRoutines(supabase, gym.id)

  return (
    <div className="flex flex-col gap-6">
      <Link href="/app/rutinas" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
        ← Rutinas de los alumnos
      </Link>
      <PageHeader
        title="Rutinas guardadas"
        description="Armalas una vez y dáselas a los alumnos que quieras. Las ven todos los profesores del gimnasio."
        actions={
          <Button nativeButton={false} render={<Link href="/app/rutinas/guardadas/nueva" />}>
            <Plus aria-hidden="true" />
            Nueva rutina guardada
          </Button>
        }
      />
      {routines.length === 0 ? (
        <EmptyState title="Todavía no hay rutinas guardadas" detail="Por ejemplo: Pecho, hombro y tríceps. La creás una vez y después elegís a qué alumnos dársela." />
      ) : (
        <ul className="flex flex-col divide-y overflow-hidden rounded-2xl border bg-card">
          {routines.map((r) => (
            <li key={r.id}>
              <Link href={`/app/rutinas/guardadas/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/50">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-semibold">{r.name}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {r.goal || 'Sin objetivo'}
                    {r.author ? ` · creada por ${r.author}` : ''}
                  </span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {r.exercises.length} {r.exercises.length === 1 ? 'ejercicio' : 'ejercicios'}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
