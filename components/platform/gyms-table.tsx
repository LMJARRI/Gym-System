'use client'

import Link from 'next/link'
import { useState } from 'react'
import { formatMoney } from '@/lib/domain'
import { formatLocalDate } from '@/lib/format'
import { filterGyms, type GymFilter, type PlatformGymRow } from '@/lib/platform'
import { EmptyState } from '@/components/page-header'
import { NativeSelect } from '@/components/native-select'
import { GymStatusBadge } from '@/components/platform/gym-status-badge'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const SHORT_DATE = { day: '2-digit', month: 'short', year: 'numeric' } as const

export function GymsTable({ gyms }: { gyms: PlatformGymRow[] }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<GymFilter>('todos')
  const rows = filterGyms(gyms, query, filter)

  if (gyms.length === 0) return <EmptyState title="Todavía no hay gimnasios" detail="Creá el primero con “Nuevo gimnasio”." />

  return (
    <section aria-label="Lista de gimnasios" className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 md:flex-row">
        <Input
          type="search"
          aria-label="Buscar gimnasio"
          placeholder="Buscar por gimnasio, dueño o email"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-10 md:max-w-sm"
        />
        <NativeSelect aria-label="Filtrar por estado" value={filter} onChange={(e) => setFilter(e.target.value as GymFilter)} className="md:w-52">
          <option value="todos">Todos</option>
          <option value="activos">Activos</option>
          <option value="vencidos">Abono vencido</option>
          <option value="suspendidos">Suspendidos</option>
          <option value="sin_dueno">Sin dueño</option>
        </NativeSelect>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Ningún gimnasio coincide con la búsqueda.</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Gimnasio</TableHead>
                <TableHead>Dueño</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Alumnos</TableHead>
                <TableHead className="text-right">Cobró este mes</TableHead>
                <TableHead>Abono</TableHead>
                <TableHead className="pr-4">Último ingreso</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((g) => (
                <TableRow key={g.id}>
                  <TableCell className="pl-4">
                    <Link href={`/plataforma/${g.id}`} className="font-semibold underline-offset-4 hover:underline">
                      {g.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {g.owners === 0 ? (
                      <span className="text-destructive">Sin dueño</span>
                    ) : (
                      <span className="flex flex-col">
                        <span>
                          {g.owner_name || 'Sin nombre'}
                          {g.owners > 1 ? ` y ${g.owners - 1} más` : ''}
                        </span>
                        <span className="text-xs text-muted-foreground">{g.owner_email}</span>
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <GymStatusBadge status={g.status} overdue={g.overdue} />
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{g.students}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{formatMoney(Number(g.income_month), g.currency)}</TableCell>
                  <TableCell>
                    {g.monthly_fee == null ? (
                      <span className="text-muted-foreground">Sin definir</span>
                    ) : (
                      <span className="flex flex-col">
                        <span className="font-mono tabular-nums">{formatMoney(Number(g.monthly_fee), g.fee_currency)}</span>
                        {g.paid_until ? <span className="text-xs text-muted-foreground">Pago hasta {formatLocalDate(g.paid_until, SHORT_DATE)}</span> : null}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="pr-4 text-muted-foreground">
                    {g.last_access_on ? formatLocalDate(g.last_access_on, SHORT_DATE) : 'Nunca'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  )
}
