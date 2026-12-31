import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requireMember } from '@/lib/session'
import { describeSession, type ExerciseHistory } from '@/lib/progress'
import { PageHeader } from '@/components/page-header'
import { WorkoutTracker, type WorkoutSet } from '@/components/student/workout-tracker'

export const metadata: Metadata = { title: 'Entrenamiento' }

export default async function WorkoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { supabase, profile } = await requireMember(['student'])
  const { data: workout } = await supabase
    .from('workouts')
    .select('id, routine_name, routine_version, status, started_at, finished_at, notes, workout_sets(id, exercise_id, exercise_name, position, set_number, planned_reps, planned_weight_kg, reps, weight_kg, duration_seconds, distance_m, completed, exercise:exercises(kind))')
    .eq('id', id)
    .eq('student_id', profile.id)
    .maybeSingle()
  if (!workout) notFound()

  // What they did last time, as a reference to beat. Optional: training works without it.
  const { data: history } = workout.status === 'in_progress' ? await supabase.rpc('exercise_progress', { p_student: profile.id }) : { data: null }
  const lastTime = Object.fromEntries(((history ?? []) as ExerciseHistory[]).map((e) => [e.key, describeSession(e.sessions[e.sessions.length - 1])]))
  const rows = (workout.workout_sets ?? []) as unknown as Array<Omit<WorkoutSet, 'timed'> & { exercise: { kind: string } | null }>
  const sets: WorkoutSet[] = rows
    .map(({ exercise, ...set }) => ({ ...set, timed: exercise?.kind === 'cardio' }))
    .sort((a, b) => a.position - b.position || a.set_number - b.set_number)

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader title={workout.routine_name} description={workout.status === 'in_progress' ? 'Anotá el peso y las repeticiones, y marcá cada serie al terminarla. Con eso se arma tu progreso.' : 'Entrenamiento finalizado.'} />
      <WorkoutTracker workoutId={workout.id} status={workout.status as 'in_progress' | 'completed' | 'abandoned'} initialSets={sets} lastTime={lastTime} />
    </div>
  )
}
