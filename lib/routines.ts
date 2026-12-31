import type { SupabaseClient } from '@supabase/supabase-js'

export type RoutineItem = {
  key: string
  exercise_id: string
  sets: number
  reps: string
  weight_kg: string
  rest_seconds: string
  duration_seconds: string
  distance_m: string
  notes: string
}

type ItemRow = {
  exercise_id: string
  position: number
  sets: number
  reps: string | null
  weight_kg: number | null
  rest_seconds: number | null
  duration_seconds: number | null
  distance_m: number | null
  notes: string | null
}

export type SavedRoutine = {
  id: string
  name: string
  goal: string
  description: string
  created_by: string | null
  author: string | null
  exercises: RoutineItem[]
}

const text = (value: number | null) => (value == null ? '' : String(value))

/** Database rows to the editor's form values, in order. */
export function toRoutineItems(rows: ItemRow[] | null | undefined): RoutineItem[] {
  return [...(rows ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((x) => ({
      key: crypto.randomUUID(),
      exercise_id: x.exercise_id,
      sets: x.sets,
      reps: x.reps ?? '',
      weight_kg: text(x.weight_kg),
      rest_seconds: text(x.rest_seconds),
      duration_seconds: text(x.duration_seconds),
      distance_m: text(x.distance_m),
      notes: x.notes ?? '',
    }))
}

export async function loadSavedRoutines(supabase: SupabaseClient, gymId: string, id?: string): Promise<SavedRoutine[]> {
  let query = supabase
    .from('routine_templates')
    .select(
      'id, name, goal, description, created_by, author:profiles!routine_templates_created_by_fkey(full_name), routine_template_exercises(exercise_id, position, sets, reps, weight_kg, rest_seconds, duration_seconds, distance_m, notes)',
    )
    .eq('gym_id', gymId)
  if (id) query = query.eq('id', id)
  const { data, error } = await query.order('name').limit(200)
  if (error) throw new Error(`No se pudieron cargar las rutinas guardadas: ${error.message}`)

  const rows = (data ?? []) as unknown as Array<{
    id: string
    name: string
    goal: string | null
    description: string | null
    created_by: string | null
    author: { full_name: string } | null
    routine_template_exercises: ItemRow[]
  }>
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    goal: r.goal ?? '',
    description: r.description ?? '',
    created_by: r.created_by,
    author: r.author?.full_name || null,
    exercises: toRoutineItems(r.routine_template_exercises),
  }))
}
