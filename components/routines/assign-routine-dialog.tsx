'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { rpcErrorMessage } from '@/lib/domain'
import { NativeSelect } from '@/components/native-select'
import type { PersonOption } from '@/components/routines/editor-data'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

export function AssignRoutineDialog({
  templateId,
  students,
  teachers,
  isOwner,
  alreadyAssigned,
  today,
}: {
  templateId: string
  students: PersonOption[]
  teachers: PersonOption[]
  isOwner: boolean
  alreadyAssigned: string[]
  today: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [startsOn, setStartsOn] = useState(today)
  const [endsOn, setEndsOn] = useState('')
  const [teacher, setTeacher] = useState('')
  const [busy, setBusy] = useState(false)

  const q = normalize(query)
  const visible = students.filter((s) => !q || normalize(`${s.full_name} ${s.member_number ?? ''}`).includes(q))
  const toggle = (id: string, checked: boolean) => setSelected((p) => (checked ? [...p, id] : p.filter((x) => x !== id)))

  async function assign(e: React.FormEvent) {
    e.preventDefault()
    if (selected.length === 0) return toast.error('Elegí al menos un alumno.')
    if (endsOn && endsOn < startsOn) return toast.error('La fecha de fin es anterior al inicio.')
    setBusy(true)
    const { data, error } = await createClient().rpc('assign_routine_template', {
      p_template: templateId,
      p_students: selected,
      p_starts_on: startsOn,
      p_ends_on: endsOn || null,
      p_teacher: teacher || null,
    })
    setBusy(false)
    if (error) return toast.error(rpcErrorMessage(error, 'No se pudo asignar la rutina'))
    const { assigned } = data as { assigned: number; skipped: number }
    toast.success(assigned === 1 ? 'Rutina asignada a 1 alumno' : `Rutina asignada a ${assigned} alumnos`)
    setOpen(false)
    setSelected([])
    setQuery('')
    router.refresh()
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>Asignar a alumnos</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Asignar a alumnos</DialogTitle>
            <DialogDescription>Cada uno recibe su copia y un aviso. Después podés ajustar la de cada alumno por separado.</DialogDescription>
          </DialogHeader>
          {students.length === 0 ? (
            <p className="text-sm text-muted-foreground">{isOwner ? 'El gimnasio todavía no tiene alumnos.' : 'Todavía no tenés alumnos asignados. Pedile al dueño que te los asigne.'}</p>
          ) : (
            <form onSubmit={assign} className="flex flex-col gap-4">
              <Input type="search" aria-label="Buscar alumno" placeholder="Buscar por nombre o número" value={query} onChange={(e) => setQuery(e.target.value)} />
              <ul aria-label="Alumnos" className="flex max-h-56 flex-col divide-y overflow-y-auto rounded-xl border">
                {visible.map((s) => {
                  const has = alreadyAssigned.includes(s.id)
                  return (
                    <li key={s.id}>
                      <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm has-disabled:cursor-default has-disabled:opacity-60">
                        <input
                          type="checkbox"
                          className="size-4 shrink-0 accent-primary"
                          checked={selected.includes(s.id)}
                          disabled={has}
                          onChange={(e) => toggle(s.id, e.target.checked)}
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {s.full_name || 'Sin nombre'}
                          {s.member_number != null ? ` (#${s.member_number})` : ''}
                        </span>
                        {has ? <span className="shrink-0 text-xs text-muted-foreground">Ya la tiene</span> : null}
                      </label>
                    </li>
                  )
                })}
                {visible.length === 0 ? <li className="px-3 py-2.5 text-sm text-muted-foreground">Ningún alumno coincide.</li> : null}
              </ul>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="as-start">Inicio</Label>
                  <Input id="as-start" type="date" required value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="as-end">Fin (opcional)</Label>
                  <Input id="as-end" type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
                </div>
              </div>
              {isOwner && teachers.length > 0 ? (
                <div className="flex flex-col gap-2">
                  <Label htmlFor="as-teacher">Profesor responsable</Label>
                  <NativeSelect id="as-teacher" value={teacher} onChange={(e) => setTeacher(e.target.value)}>
                    <option value="">Yo (dueño)</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.full_name}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              ) : null}
              <DialogFooter>
                <Button type="submit" disabled={busy || selected.length === 0}>
                  {busy ? 'Asignando…' : selected.length === 0 ? 'Asignar' : `Asignar a ${selected.length} ${selected.length === 1 ? 'alumno' : 'alumnos'}`}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
