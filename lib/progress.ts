export type ExerciseSession = {
  at: string
  sets: number
  top_weight: number | null
  top_reps: number | null
  max_reps: number | null
  total_reps: number | null
  volume: number | null
  one_rm: number | null
  duration_seconds: number | null
  distance_m: number | null
}
export type ExerciseHistory = { key: string; name: string; muscle_group: string | null; sessions: ExerciseSession[] }

/** `t` is a timestamp in milliseconds. */
export type Point = { t: number; value: number }

export type MetricKey = 'top_weight' | 'max_reps' | 'one_rm' | 'volume' | 'total_reps' | 'duration' | 'distance'
export type Metric = { key: MetricKey; label: string; unit: string; help: string; of: (s: ExerciseSession) => number | null }

export const EXERCISE_METRICS: Metric[] = [
  { key: 'top_weight', label: 'Peso', unit: 'kg', help: 'El peso más alto de cada entrenamiento.', of: (s) => s.top_weight },
  { key: 'max_reps', label: 'Repeticiones', unit: 'reps', help: 'La serie con más repeticiones de cada entrenamiento.', of: (s) => s.max_reps },
  { key: 'one_rm', label: 'Fuerza estimada', unit: 'kg', help: 'El peso máximo para una sola repetición, calculado a partir del peso y las repeticiones. Es una estimación: no hace falta probarlo.', of: (s) => s.one_rm },
  { key: 'volume', label: 'Volumen', unit: 'kg', help: 'Todo el peso movido en el entrenamiento: peso por repeticiones, sumando las series.', of: (s) => s.volume },
  { key: 'total_reps', label: 'Reps totales', unit: 'reps', help: 'Todas las repeticiones del entrenamiento sumadas.', of: (s) => s.total_reps },
  { key: 'duration', label: 'Duración', unit: 'min', help: 'Tiempo total del ejercicio en cada entrenamiento.', of: (s) => (s.duration_seconds == null ? null : s.duration_seconds / 60) },
  { key: 'distance', label: 'Distancia', unit: 'm', help: 'Distancia total del ejercicio en cada entrenamiento.', of: (s) => s.distance_m },
]

export function pointsOf(sessions: ExerciseSession[], metric: Metric): Point[] {
  return sessions.flatMap((s) => {
    const value = metric.of(s)
    return value == null || Number(value) <= 0 ? [] : [{ t: Date.parse(s.at), value: Number(value) }]
  })
}

/** Only the measures this exercise has data for. Total reps matter when there is no weight to multiply by. */
export function metricsFor(sessions: ExerciseSession[]): Metric[] {
  const weighted = sessions.some((s) => s.top_weight != null)
  return EXERCISE_METRICS.filter((m) => (m.key !== 'total_reps' || !weighted) && pointsOf(sessions, m).length > 0)
}

export function formatNumber(value: number, decimals = 1): string {
  return new Intl.NumberFormat('es-AR', { maximumFractionDigits: decimals }).format(value)
}

/** "40 kg × 10", "12 reps", "20 min · 3.000 m": how a session went, in one line. */
export function describeSession(s: ExerciseSession): string {
  if (s.top_weight != null) return `${formatNumber(Number(s.top_weight), 2)} kg${s.top_reps ? ` × ${s.top_reps}` : ''}`
  if (s.max_reps) return `${s.max_reps} reps`
  const parts = [
    s.duration_seconds ? `${formatNumber(s.duration_seconds / 60)} min` : '',
    s.distance_m ? `${formatNumber(Number(s.distance_m), 0)} m` : '',
  ].filter(Boolean)
  return parts.join(' · ') || `${s.sets} ${s.sets === 1 ? 'serie' : 'series'}`
}

/** Heaviest set, then most reps; without weight, most reps, then longest. The earliest one wins a tie. */
export function bestSession(sessions: ExerciseSession[]): ExerciseSession | undefined {
  const rank = (s: ExerciseSession) =>
    s.top_weight != null
      ? [Number(s.top_weight), s.top_reps ?? 0]
      : [0, s.max_reps ?? 0, Number(s.distance_m ?? 0), s.duration_seconds ?? 0]
  return sessions.reduce<ExerciseSession | undefined>((best, s) => {
    if (!best) return s
    const a = rank(s)
    const b = rank(best)
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const diff = (a[i] ?? 0) - (b[i] ?? 0)
      if (diff !== 0) return diff > 0 ? s : best
    }
    return best
  }, undefined)
}

export function changeText(points: Point[], unit: string): string | null {
  if (points.length < 2) return null
  const diff = Math.round((points[points.length - 1].value - points[0].value) * 10) / 10
  if (diff === 0) return 'Igual que al empezar'
  return `${diff > 0 ? '+' : '−'}${formatNumber(Math.abs(diff))} ${unit} desde el primer registro`
}

/** Round axis values covering the data (never negative: these are weights, repetitions and sizes), with a little air when everything is the same. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) {
    const pad = Math.max(Math.abs(min) * 0.05, 1)
    min = Math.max(min - pad, 0)
    max += pad
  }
  const raw = (max - min) / Math.max(count - 1, 1)
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? raw
  const start = Math.max(Math.floor(min / step) * step, 0)
  const ticks: number[] = []
  for (let i = 0; i < 20; i++) {
    const tick = Number((start + i * step).toFixed(6))
    ticks.push(tick)
    if (tick >= max) break
  }
  return ticks
}
