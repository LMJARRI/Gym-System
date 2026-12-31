import type { Metadata } from 'next'
import { requireMember } from '@/lib/session'
import { isUuid } from '@/lib/mercadopago'
import { toRoutineItems } from '@/lib/routines'
import { PageHeader } from '@/components/page-header'
import { RoutineEditor } from '@/components/routines/routine-editor'
import { loadEditorData } from '@/components/routines/editor-data'

export const metadata: Metadata = { title: 'Nueva rutina guardada' }

export default async function NewSavedRoutinePage({ searchParams }: { searchParams: Promise<{ desde?: string }> }) {
  const { supabase, gym } = await requireMember(['owner', 'teacher'])
  const { desde } = await searchParams
  const [{ exercises }, { data: source }] = await Promise.all([
    loadEditorData(supabase, gym.id, false),
    isUuid(desde)
      ? supabase
          .from('routines')
          .select('name, goal, description, routine_exercises(exercise_id, position, sets, reps, weight_kg, rest_seconds, duration_seconds, distance_m, notes)')
          .eq('id', desde)
          .eq('gym_id', gym.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Nueva rutina guardada"
        description={source ? 'Copiamos los ejercicios de la rutina del alumno. Revisá los pesos y las notas personales antes de guardarla.' : 'No se la asignás a nadie todavía: primero la guardás y después elegís a los alumnos.'}
      />
      <RoutineEditor
        savedMode
        students={[]}
        teachers={[]}
        exercises={exercises}
        isOwner={false}
        initial={{
          student_id: '',
          teacher_id: '',
          name: source?.name ?? '',
          goal: source?.goal ?? '',
          description: source?.description ?? '',
          starts_on: '',
          ends_on: '',
          status: 'active',
          exercises: toRoutineItems(source?.routine_exercises),
        }}
      />
    </div>
  )
}
