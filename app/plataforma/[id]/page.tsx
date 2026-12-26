import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requirePlatformAdmin } from '@/lib/session'
import { formatMoney } from '@/lib/domain'
import { formatDateTime } from '@/lib/format'
import { isUuid } from '@/lib/mercadopago'
import type { PlatformGym } from '@/lib/platform'
import { PageHeader, SectionTitle } from '@/components/page-header'
import { GymEditForm } from '@/components/platform/gym-edit-form'
import { GymStatusAction } from '@/components/platform/gym-status-action'
import { GymStatusBadge } from '@/components/platform/gym-status-badge'
import { InviteOwnerDialog } from '@/components/platform/invite-owner-dialog'
import { Metric } from '@/components/platform/metric'

export const metadata: Metadata = { title: 'Gimnasio' }

export default async function PlatformGymPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ nuevo?: string }>
}) {
  const { supabase } = await requirePlatformAdmin()
  const [{ id }, { nuevo }] = await Promise.all([params, searchParams])
  if (!isUuid(id)) notFound()
  const { data, error } = await supabase.rpc('platform_gym', { p_gym: id })
  if (error) return <p className="text-sm text-destructive">No se pudo cargar el gimnasio.</p>
  if (!data) notFound()
  const gym = data as PlatformGym

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <Link href="/plataforma" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          ← Todos los gimnasios
        </Link>
        <PageHeader
          title={gym.name}
          description={
            <>
              Código para alumnos: <span className="font-mono font-bold text-foreground">{gym.join_code}</span> · Último ingreso:{' '}
              {gym.last_access_at ? formatDateTime(gym.last_access_at, gym.timezone) : 'nunca'}
            </>
          }
          actions={
            <>
              <GymStatusBadge status={gym.status} overdue={gym.overdue} />
              <GymStatusAction gymId={gym.id} status={gym.status} />
            </>
          }
        />
        {gym.status === 'suspended' && gym.suspend_reason ? <p className="text-sm text-destructive">Motivo de la suspensión: {gym.suspend_reason}</p> : null}
      </div>

      <section aria-label="Indicadores" className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Metric label="Alumnos" value={gym.students} />
        <Metric label="Membresías activas" value={gym.memberships_active} />
        <Metric label="Cobró este mes" value={formatMoney(Number(gym.income_month), gym.currency)} />
        <Metric label="Asistencias, 30 días" value={gym.attendance_30d} />
        <Metric label="Profesores" value={gym.teachers} />
        <Metric label="Recepción" value={gym.staff} />
      </section>

      <section aria-labelledby="owners-title" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <SectionTitle id="owners-title">Dueños</SectionTitle>
          <InviteOwnerDialog gymId={gym.id} initialOpen={nuevo === '1' && gym.owners.length === 0} />
        </div>
        {gym.owners.length === 0 ? (
          <p className="text-sm text-muted-foreground">Este gimnasio todavía no tiene dueño.</p>
        ) : (
          <ul className="flex flex-col divide-y overflow-hidden rounded-2xl border bg-card">
            {gym.owners.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-semibold">{o.full_name || 'Sin nombre'}</span>
                  <span className="truncate text-xs text-muted-foreground">{o.email}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {o.account_status === 'inactive' ? 'Inactivo' : o.pending ? 'Todavía no entró' : 'Activo'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <GymEditForm key={gym.id} gym={gym} />
    </div>
  )
}
