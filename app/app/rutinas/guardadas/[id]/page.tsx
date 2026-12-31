import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireMember } from '@/lib/session'
import { todayIn } from '@/lib/format'
import { isUuid } from '@/lib/mercadopago'
import { loadSavedRoutines } from '@/lib/routines'
import { PageHeader, SectionTitle } from '@/components/page-header'
import { RoutineEditor } from '@/components/routines/routine-editor'
import { AssignRoutineDialog } from '@/components/routines/assign-routine-dialog'
import { DeleteSavedRoutineButton } from '@/components/routines/delete-saved-routine-button'
import { loadEditorData } from '@/components/routines/editor-data'

export const metadata: Metadata = { title: 'Rutina guardada' }

export default async function SavedRoutinePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { supabase, gym, profile } = await requireMember(['owner', 'teacher'])
  if (!isUuid(id)) notFound()
  const isOwner = profile.role === 'owner'
  const [[routine], { students, exercises, teachers }, { data: active }] = await Promise.all([
    loadSavedRoutines(supabase, gym.id, id),
    loadEditorData(supabase, gym.id, isOwner),
    supabase.from('routines').select('student_id').eq('template_id', id).eq('status', 'active'),
  ])
  if (!routine) notFound()
  const canEdit = isOwner || routine.created_by === profile.id
  const nameOf = (exerciseId: string) => exercises.find((e) => e.id === exerciseId)?.name ?? 'Ejercicio'

  return (
    <div className="flex flex-col gap-6">
      <Link href="/app/rutinas/guardadas" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
        ← Rutinas guardadas
      </Link>
      <PageHeader
        title={routine.name}
        description="Cada alumno recibe su propia copia. Si después cambiás esta rutina, las que ya diste no se modifican."
        actions={
          <>
            {canEdit ? <DeleteSavedRoutineButton id={routine.id} name={routine.name} /> : null}
            <AssignRoutineDialog
              templateId={routine.id}
              students={students}
              teachers={teachers}
              isOwner={isOwner}
              alreadyAssigned={(active ?? []).map((r) => r.student_id as string)}
              today={todayIn(gym.timezone)}
            />
          </>
        }
      />
      {canEdit ? (
        <RoutineEditor
          key={routine.id}
          savedMode
          students={[]}
          teachers={[]}
          exercises={exercises}
          isOwner={isOwner}
          initial={{
            id: routine.id,
            student_id: '',
            teacher_id: '',
            name: routine.name,
            goal: routine.goal,
            description: routine.description,
            starts_on: '',
            ends_on: '',
            status: 'active',
            exercises: routine.exercises,
          }}
        />
      ) : (
        <section aria-labelledby="ex-title" className="flex flex-col gap-3">
          <SectionTitle id="ex-title">Ejercicios</SectionTitle>
          {routine.description ? <p className="whitespace-pre-line text-sm text-muted-foreground">{routine.description}</p> : null}
          <ol className="flex flex-col divide-y overflow-hidden rounded-2xl border bg-card">
            {routine.exercises.map((x) => (
              <li key={x.key} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="font-semibold">{nameOf(x.exercise_id)}</span>
                <span className="font-mono text-muted-foreground">
                  {x.sets} × {x.reps || (x.duration_seconds ? `${x.duration_seconds} s` : x.distance_m ? `${x.distance_m} m` : '—')}
                  {x.weight_kg ? ` · ${x.weight_kg} kg` : ''}
                </span>
              </li>
            ))}
          </ol>
          <p className="text-xs text-muted-foreground">Solo quien la creó o el dueño pueden modificarla. Para adaptarla a un alumno, usala como punto de partida en “Nueva rutina”.</p>
        </section>
      )}
    </div>
  )
}
