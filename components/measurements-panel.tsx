'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { formatLocalDate } from '@/lib/format'
import type { Measurement } from '@/lib/measurements'
import { changeText, formatNumber } from '@/lib/progress'
import { LineChart, MetricPicker } from '@/components/progress/line-chart'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { SectionTitle } from '@/components/page-header'

const FIELDS = [
  ['weight_kg', 'Peso', 'kg', 20, 400],
  ['height_cm', 'Altura', 'cm', 50, 260],
  ['chest_cm', 'Pecho', 'cm', 10, 300],
  ['waist_cm', 'Cintura', 'cm', 10, 300],
  ['hip_cm', 'Cadera', 'cm', 10, 300],
  ['arm_cm', 'Brazo', 'cm', 10, 300],
  ['thigh_cm', 'Muslo', 'cm', 10, 300],
] as const

type FieldKey = (typeof FIELDS)[number][0]

/** `rows` come newest first. */
export function MeasurementsPanel({
  studentId,
  gymId,
  rows,
  canEdit,
  viewerId,
  today,
}: {
  studentId: string
  gymId: string
  rows: Measurement[]
  canEdit: boolean
  viewerId: string
  today: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [values, setValues] = useState<Record<string, string>>({})
  const [date, setDate] = useState(today)
  const [metric, setMetric] = useState<FieldKey>('weight_kg')

  const charts = FIELDS.map(([key, label, unit]) => ({
    key,
    label,
    unit,
    // Calendar dates: placed at noon UTC so they never shift a day.
    points: rows.flatMap((r) => (r[key] == null ? [] : [{ t: Date.parse(`${r.measured_on}T12:00:00Z`), value: Number(r[key]) }])).reverse(),
  })).filter((c) => c.points.length > 0)
  const charted = charts.find((c) => c.key === metric) ?? charts[0]

  async function save(e: React.FormEvent) {
    e.preventDefault()
    const row: Record<string, unknown> = { gym_id: gymId, student_id: studentId, measured_on: date, notes: values.notes?.trim() || null }
    let any = false
    for (const [key, label, , min, max] of FIELDS) {
      const raw = values[key]
      if (!raw) continue
      const n = Number(raw)
      if (!(n >= min && n <= max)) return toast.error(`${label} fuera de rango (${min}–${max}).`)
      row[key] = n
      any = true
    }
    if (!any) return toast.error('Cargá al menos una medida.')
    setBusy(true)
    const { error } = await createClient().from('body_measurements').insert(row)
    setBusy(false)
    if (error) return toast.error('No se pudo guardar la medición.')
    toast.success('Medición guardada')
    setOpen(false)
    setValues({})
    router.refresh()
  }

  async function remove(row: Measurement) {
    if (!window.confirm('¿Eliminar esta medición?')) return
    setBusy(true)
    const { error } = await createClient().from('body_measurements').delete().eq('id', row.id)
    setBusy(false)
    if (error) return toast.error('No se pudo eliminar la medición.')
    toast.success('Medición eliminada')
    router.refresh()
  }

  return (
    <section aria-labelledby="meas-title" className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <SectionTitle id="meas-title">Medidas corporales</SectionTitle>
        {canEdit && <Button variant="outline" size="sm" onClick={() => setOpen(true)}>Nueva medición</Button>}
      </div>

      {rows.length > 0 ? (
        <>
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {FIELDS.map(([key, label, unit]) => {
              // Not every measurement includes every field: compare the last two that have it.
              const [current, previous] = rows.filter((r) => r[key] != null)
              if (!current) return null
              const delta = previous ? Number(current[key]) - Number(previous[key]) : 0
              return (
                <div key={key} className="flex flex-col gap-0.5 rounded-2xl border bg-card p-3">
                  <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</dt>
                  <dd className="font-mono text-xl font-bold tabular-nums">
                    {formatNumber(Number(current[key]))} <span className="text-sm font-normal text-muted-foreground">{unit}</span>
                  </dd>
                  {Math.abs(delta) >= 0.05 && (
                    <dd className="font-mono text-xs text-muted-foreground">
                      {delta > 0 ? '+' : '−'}
                      {formatNumber(Math.abs(delta))} vs. anterior
                    </dd>
                  )}
                </div>
              )
            })}
          </dl>

          {charted ? (
            <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
              <MetricPicker label="Medida del gráfico" options={charts} value={charted.key} onChange={setMetric} />
              <p className="text-sm">
                <span className="font-semibold">{charted.label}</span>
                <span className="text-muted-foreground"> · {changeText(charted.points, charted.unit) ?? 'La evolución se ve con la próxima medición'}</span>
              </p>
              <LineChart key={charted.key} points={charted.points} unit={charted.unit} label={charted.label} timeZone="UTC" />
            </div>
          ) : null}

          <details className="text-sm">
            <summary className="cursor-pointer rounded-md font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50">Ver todas las mediciones ({rows.length})</summary>
            <div className="mt-3 max-h-72 overflow-auto rounded-2xl border bg-card px-4 py-2">
              <table className="w-full text-left">
                <thead className="text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-1.5 pr-3 font-semibold">Fecha</th>
                    {charts.map((c) => (
                      <th key={c.key} scope="col" className="py-1.5 pr-3 text-right font-semibold">{c.label}</th>
                    ))}
                    <th scope="col"><span className="sr-only">Acciones</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y tabular-nums">
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className="whitespace-nowrap py-1.5 pr-3">
                        {formatLocalDate(r.measured_on, { day: '2-digit', month: 'short', year: 'numeric' })}
                        {r.notes ? <span className="block max-w-48 whitespace-normal text-xs text-muted-foreground">{r.notes}</span> : null}
                      </td>
                      {charts.map((c) => (
                        <td key={c.key} className="py-1.5 pr-3 text-right">{r[c.key] == null ? '—' : formatNumber(Number(r[c.key]))}</td>
                      ))}
                      <td className="py-1.5 text-right">
                        {canEdit && r.recorded_by === viewerId ? (
                          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => remove(r)} aria-label={`Eliminar la medición del ${r.measured_on}`}>
                            Eliminar
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Sin mediciones registradas. Cargá la primera para empezar a ver la evolución.</p>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nueva medición</DialogTitle></DialogHeader>
          <form id="measure" onSubmit={save} className="grid grid-cols-2 gap-3">
            <div className="col-span-2 flex flex-col gap-2">
              <Label htmlFor="m-date">Fecha</Label>
              <Input id="m-date" type="date" required max={today} value={date} onChange={(e) => setDate(e.target.value)} className="h-10" />
            </div>
            {FIELDS.map(([key, label, unit, min, max]) => (
              <div key={key} className="flex flex-col gap-2">
                <Label htmlFor={`m-${key}`}>{label} ({unit})</Label>
                <Input
                  id={`m-${key}`}
                  type="number"
                  step="0.1"
                  min={min}
                  max={max}
                  value={values[key] ?? ''}
                  onChange={(e) => setValues({ ...values, [key]: e.target.value })}
                  className="h-10 font-mono"
                />
              </div>
            ))}
            <div className="col-span-2 flex flex-col gap-2">
              <Label htmlFor="m-notes">Notas</Label>
              <Input id="m-notes" maxLength={500} value={values.notes ?? ''} onChange={(e) => setValues({ ...values, notes: e.target.value })} className="h-10" />
            </div>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button type="submit" form="measure" disabled={busy}>Guardar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
