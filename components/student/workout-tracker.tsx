'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { Check } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export type WorkoutSet = {
  id: string
  exercise_id: string | null
  exercise_name: string
  position: number
  set_number: number
  planned_reps: string | null
  planned_weight_kg: number | null
  reps: number | null
  weight_kg: number | null
  duration_seconds: number | null
  distance_m: number | null
  completed: boolean
  /** Cardio is measured in time and distance instead of repetitions and weight. */
  timed: boolean
}

/** "10" is a number of repetitions; "8-12" or "al fallo" need the student to say how many they did. */
function plannedReps(s: WorkoutSet): number | null {
  const text = s.planned_reps?.trim() ?? ''
  return /^\d{1,3}$/.test(text) && Number(text) > 0 ? Number(text) : null
}

export function WorkoutTracker({
  workoutId,
  status,
  initialSets,
  lastTime,
}: {
  workoutId: string
  status: 'in_progress' | 'completed' | 'abandoned'
  initialSets: WorkoutSet[]
  /** Best set of the previous session, by exercise. */
  lastTime: Record<string, string>
}) {
  const router = useRouter()
  const [sets, setSets] = useState(initialSets)
  const [finishing, setFinishing] = useState(false)
  const editable = status === 'in_progress'
  const done = sets.filter((s) => s.completed).length

  const groups: Array<{ position: number; name: string; items: WorkoutSet[] }> = []
  for (const s of sets) {
    const last = groups[groups.length - 1]
    if (last && last.position === s.position) last.items.push(s)
    else groups.push({ position: s.position, name: s.exercise_name, items: [s] })
  }

  async function update(id: string, patch: Partial<WorkoutSet>) {
    const before = sets
    setSets((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)))
    const { error } = await createClient().from('workout_sets').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
    if (error) {
      setSets(before)
      toast.error('No se pudo guardar la serie.')
    }
  }

  function toggle(s: WorkoutSet) {
    if (s.completed) return update(s.id, { completed: false })
    // Marking the set as done without typing anything means it went as planned.
    const reps = s.timed ? null : (s.reps ?? plannedReps(s))
    if (!s.timed && reps === null && s.planned_reps) toast.info('Anotá cuántas repeticiones hiciste para verlas en tu progreso.')
    return update(s.id, { completed: true, reps })
  }

  function numberOrNull(v: string, max: number) {
    if (v === '') return null
    const n = Number(v)
    return n >= 0 && n <= max ? n : undefined
  }

  async function finish(nextStatus: 'completed' | 'abandoned') {
    setFinishing(true)
    const { error } = await createClient().from('workouts').update({ status: nextStatus, finished_at: new Date().toISOString() }).eq('id', workoutId)
    setFinishing(false)
    if (error) return toast.error('No se pudo cerrar el entrenamiento.')
    toast.success(nextStatus === 'completed' ? `Entrenamiento completado: ${done} de ${sets.length} series` : 'Entrenamiento abandonado')
    router.push('/app/alumno/progreso')
    router.refresh()
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-semibold">Progreso</span>
          <span className="font-mono tabular-nums">{done}/{sets.length} series</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={sets.length} aria-valuenow={done} aria-label="Series completadas">
          <div className="h-full bg-success transition-all" style={{ width: `${sets.length ? (done / sets.length) * 100 : 0}%` }} />
        </div>
      </div>

      {groups.map((g) => (
        <section key={g.position} aria-label={g.name} className="flex flex-col gap-2 rounded-2xl border bg-card p-4">
          <h2 className="font-bold">
            <span className="mr-2 font-mono text-xs text-muted-foreground">{g.position}</span>
            {g.name}
          </h2>
          {lastTime[g.items[0].exercise_id ?? g.name.toLowerCase()] ? (
            <p className="text-xs text-muted-foreground">
              La última vez: <span className="font-semibold text-foreground">{lastTime[g.items[0].exercise_id ?? g.name.toLowerCase()]}</span>
            </p>
          ) : null}
          <ul className="flex flex-col gap-2">
            {g.items.map((s) => (
              <li key={s.id} className={cn('flex items-center gap-2 rounded-xl border px-3 py-2', s.completed && 'border-success/40 bg-success/10')}>
                <span className="w-12 shrink-0 font-mono text-xs text-muted-foreground">Serie {s.set_number}</span>
                {s.timed ? (
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  <Input
                    aria-label={`Minutos serie ${s.set_number}`}
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min={0}
                    max={1440}
                    placeholder="min"
                    disabled={!editable}
                    defaultValue={s.duration_seconds == null ? '' : Math.round((s.duration_seconds / 60) * 100) / 100}
                    onBlur={(e) => {
                      const v = numberOrNull(e.target.value, 1440)
                      if (v === undefined) return
                      const seconds = v === null ? null : Math.round(v * 60)
                      if (seconds !== s.duration_seconds) update(s.id, { duration_seconds: seconds })
                    }}
                    className="h-9 w-16 px-2 font-mono md:w-20"
                  />
                  <span className="text-xs text-muted-foreground">min</span>
                  <Input
                    aria-label={`Metros serie ${s.set_number}`}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={1000000}
                    placeholder="m"
                    disabled={!editable}
                    defaultValue={s.distance_m ?? ''}
                    onBlur={(e) => {
                      const v = numberOrNull(e.target.value, 1000000)
                      if (v !== undefined && v !== s.distance_m) update(s.id, { distance_m: v })
                    }}
                    className="h-9 w-16 px-2 font-mono md:w-24"
                  />
                  <span className="text-xs text-muted-foreground">m</span>
                </div>
                ) : (
                <div className="flex flex-1 items-center gap-2">
                  <Input
                    aria-label={`Repeticiones serie ${s.set_number}`}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={1000}
                    placeholder={s.planned_reps ?? 'reps'}
                    disabled={!editable}
                    key={s.reps ?? 'empty'}
                    defaultValue={s.reps ?? ''}
                    onBlur={(e) => {
                      const v = numberOrNull(e.target.value, 1000)
                      if (v !== undefined && v !== s.reps) update(s.id, { reps: v })
                    }}
                    className="h-9 w-16 px-2 font-mono md:w-20"
                  />
                  <span className="text-xs text-muted-foreground">reps</span>
                  <Input
                    aria-label={`Peso serie ${s.set_number}`}
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    min={0}
                    max={1000}
                    placeholder={s.planned_weight_kg != null ? String(s.planned_weight_kg) : 'kg'}
                    disabled={!editable}
                    defaultValue={s.weight_kg ?? ''}
                    onBlur={(e) => {
                      const v = numberOrNull(e.target.value, 1000)
                      if (v !== undefined && v !== s.weight_kg) update(s.id, { weight_kg: v })
                    }}
                    className="h-9 w-16 px-2 font-mono md:w-20"
                  />
                  <span className="text-xs text-muted-foreground">kg</span>
                </div>
                )}
                <Button
                  size="icon"
                  variant={s.completed ? 'default' : 'outline'}
                  aria-label={s.completed ? `Desmarcar serie ${s.set_number}` : `Completar serie ${s.set_number}`}
                  aria-pressed={s.completed}
                  disabled={!editable}
                  onClick={() => toggle(s)}
                  className={cn(s.completed && 'bg-success text-success-foreground hover:bg-success/90')}
                >
                  <Check aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {editable && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" disabled={finishing} onClick={() => finish('abandoned')}>Abandonar</Button>
          <Button disabled={finishing} onClick={() => finish('completed')}>Finalizar entrenamiento</Button>
        </div>
      )}
    </div>
  )
}
