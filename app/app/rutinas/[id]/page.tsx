import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireMember } from '@/lib/session'
import { ROUTINE_STATUS_LABEL, type RoutineStatus } from '@/lib/domain'
import { PageHeader } from '@/components/page-header'
import { RoutineEditor, type RoutineDraft } from '@/components/routines/routine-editor'
import { loadEditorData } from '@/components/routines/editor-data'
import { toRoutineItems } from '@/lib/routines'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Editar rutina' }

export default async function EditRoutinePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { supabase, gym, profile } = await requireMember(['owner', 'teacher'])

  const { data: routine } = await supabase
    .from('routines')
    .select('id, name, goal, description, student_id, teacher_id, starts_on, ends_on, status, version, routine_exercises(exercise_id, position, sets, reps, weight_kg, rest_seconds, duration_seconds, distance_m, notes)')
    .eq('id', id)
    .eq('gym_id', gym.id)
    .maybeSingle()
  if (!routine) notFound()

  const { students, exercises, teachers } = await loadEditorData(supabase, gym.id, profile.role === 'owner')

  const initial: RoutineDraft = {
    id: routine.id,
    student_id: routine.student_id,
    teacher_id: routine.teacher_id ?? '',
    name: routine.name,
    goal: routine.goal ?? '',
    description: routine.description ?? '',
    starts_on: routine.starts_on,
    ends_on: routine.ends_on ?? '',
    status: routine.status as RoutineStatus,
    exercises: toRoutineItems(routine.routine_exercises),
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={routine.name}
        description={`${ROUTINE_STATUS_LABEL[routine.status as RoutineStatus]} · versión ${routine.version}. Al guardar se crea una versión nueva y el alumno recibe un aviso.`}
        actions={
          <Button variant="outline" nativeButton={false} render={<Link href={`/app/rutinas/guardadas/nueva?desde=${routine.id}`} />}>
            Guardar para reutilizar
          </Button>
        }
      />
      <RoutineEditor students={students} exercises={exercises} teachers={teachers} isOwner={profile.role === 'owner'} initial={initial} />
    </div>
  )
}
