'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import {
  bestSession,
  changeText,
  describeSession,
  formatNumber,
  metricsFor,
  pointsOf,
  type ExerciseHistory,
  type ExerciseSession,
  type MetricKey,
} from '@/lib/progress'
import { LineChart, MetricPicker, Sparkline } from '@/components/progress/line-chart'
import { NativeSelect } from '@/components/native-select'
import { SectionTitle } from '@/components/page-header'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

export function ExerciseProgress({ exercises, timeZone, own }: { exercises: ExerciseHistory[]; timeZone: string; own: boolean }) {
  const [query, setQuery] = useState('')
  const [muscle, setMuscle] = useState('')
  const [open, setOpen] = useState<string | null>(exercises[0]?.key ?? null)

  const muscles = [...new Set(exercises.flatMap((e) => e.muscle_group ?? []))].sort((a, b) => a.localeCompare(b, 'es'))
  const visible = exercises.filter((e) => (!muscle || e.muscle_group === muscle) && normalize(e.name).includes(normalize(query)))

  return (
    <section aria-labelledby="ex-progress" className="flex flex-col gap-3">
      <SectionTitle id="ex-progress">Progreso por ejercicio</SectionTitle>
      {exercises.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {own
            ? 'Todavía no hay datos. Empezá una rutina, anotá el peso y las repeticiones de cada serie, marcala con el tilde y finalizá el entrenamiento.'
            : 'Todavía no registró entrenamientos.'}
        </p>
      ) : (
        <>
          {exercises.length > 5 ? (
            <div className="flex flex-col gap-2 md:flex-row">
              <Input type="search" aria-label="Buscar ejercicio" placeholder="Buscar ejercicio" value={query} onChange={(e) => setQuery(e.target.value)} className="h-10 md:max-w-xs" />
              {muscles.length > 1 ? (
                <NativeSelect aria-label="Grupo muscular" value={muscle} onChange={(e) => setMuscle(e.target.value)} className="md:w-48">
                  <option value="">Todos los músculos</option>
                  {muscles.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </NativeSelect>
              ) : null}
            </div>
          ) : null}
          {visible.length === 0 ? <p className="text-sm text-muted-foreground">Ningún ejercicio coincide.</p> : null}
          <ul className="flex flex-col gap-2">
            {visible.map((e) => (
              <ExerciseCard key={e.key} exercise={e} timeZone={timeZone} open={open === e.key} onToggle={() => setOpen(open === e.key ? null : e.key)} />
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

function ExerciseCard({ exercise, timeZone, open, onToggle }: { exercise: ExerciseHistory; timeZone: string; open: boolean; onToggle: () => void }) {
  const { sessions } = exercise
  const metrics = metricsFor(sessions)
  const last = sessions[sessions.length - 1]
  const panelId = `ex-${exercise.key}`

  return (
    <li className="rounded-2xl border bg-card">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-semibold">{exercise.name}</span>
          <span className="truncate text-xs text-muted-foreground">
            Última vez: <span className="font-semibold text-foreground">{describeSession(last)}</span>
            {exercise.muscle_group ? ` · ${exercise.muscle_group}` : ''}
          </span>
        </span>
        {metrics[0] ? <Sparkline points={pointsOf(sessions, metrics[0])} /> : null}
        <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open ? (
        <div id={panelId} className="border-t px-4 py-4">
          <ExerciseDetail sessions={sessions} metrics={metrics} timeZone={timeZone} />
        </div>
      ) : null}
    </li>
  )
}

function ExerciseDetail({ sessions, metrics, timeZone }: { sessions: ExerciseSession[]; metrics: ReturnType<typeof metricsFor>; timeZone: string }) {
  const [metricKey, setMetricKey] = useState<MetricKey | undefined>(metrics[0]?.key)
  const metric = metrics.find((m) => m.key === metricKey) ?? metrics[0]
  const points = metric ? pointsOf(sessions, metric) : []
  const best = bestSession(sessions)
  const change = metric ? changeText(points, metric.unit) : null
  const day = (iso: string) => new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: 'short', year: 'numeric', timeZone }).format(new Date(iso))
  const strongest = Math.max(0, ...sessions.map((s) => Number(s.one_rm ?? 0)))

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {best ? <Stat label="Mejor marca" value={describeSession(best)} detail={day(best.at)} /> : null}
        {strongest > 0 ? <Stat label="Fuerza estimada" value={`${formatNumber(strongest)} kg`} detail="para una repetición" /> : null}
        <Stat label="Entrenamientos" value={String(sessions.length)} detail={`desde el ${day(sessions[0].at)}`} />
      </dl>

      {metric ? (
        <div className="flex flex-col gap-3">
          <MetricPicker label="Qué mostrar en el gráfico" options={metrics} value={metric.key} onChange={setMetricKey} />
          <p className="text-sm text-muted-foreground">
            {metric.help}
            {change ? <span className="font-semibold text-foreground"> {change}.</span> : null}
          </p>
          <LineChart key={metric.key} points={points} unit={metric.unit} label={metric.label} timeZone={timeZone} />
          {points.length === 1 ? <p className="text-xs text-muted-foreground">La evolución se empieza a ver con el próximo entrenamiento.</p> : null}
        </div>
      ) : null}

      <details className="text-sm">
        <summary className="cursor-pointer rounded-md font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50">Ver todos los registros</summary>
        <div className="mt-3 max-h-72 overflow-auto">
          <table className="w-full text-left">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="py-1.5 pr-3 font-semibold">Fecha</th>
                <th scope="col" className="py-1.5 pr-3 font-semibold">Mejor serie</th>
                <th scope="col" className="py-1.5 pr-3 text-right font-semibold">Series</th>
                <th scope="col" className="py-1.5 pr-3 text-right font-semibold">Reps</th>
                <th scope="col" className="py-1.5 text-right font-semibold">Volumen</th>
              </tr>
            </thead>
            <tbody className="divide-y tabular-nums">
              {[...sessions].reverse().map((s) => (
                <tr key={s.at}>
                  <td className="whitespace-nowrap py-1.5 pr-3">{day(s.at)}</td>
                  <td className="whitespace-nowrap py-1.5 pr-3 font-semibold">{describeSession(s)}</td>
                  <td className="py-1.5 pr-3 text-right">{s.sets}</td>
                  <td className="py-1.5 pr-3 text-right">{s.total_reps ?? '—'}</td>
                  <td className="whitespace-nowrap py-1.5 text-right">{s.volume ? `${formatNumber(Number(s.volume), 0)} kg` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}

function Stat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-xl border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-bold">{value}</dd>
      <dd className="text-xs text-muted-foreground">{detail}</dd>
    </div>
  )
}
