import type { Metadata } from 'next'
import { requirePlatformAdmin } from '@/lib/session'
import { formatMoney } from '@/lib/domain'
import { monthlyFees, type PlatformOverview } from '@/lib/platform'
import { PageHeader } from '@/components/page-header'
import { Metric } from '@/components/platform/metric'
import { GymsTable } from '@/components/platform/gyms-table'
import { CreateGymDialog } from '@/components/platform/create-gym-dialog'
import { SelfServiceSwitch } from '@/components/platform/self-service-switch'

export const metadata: Metadata = { title: 'Plataforma' }

export default async function PlatformPage() {
  const { supabase } = await requirePlatformAdmin()
  const { data, error } = await supabase.rpc('platform_overview')
  if (error || !data) return <p className="text-sm text-destructive">No se pudieron cargar los gimnasios.</p>

  const { gyms, allow_self_service } = data as PlatformOverview
  const fees = monthlyFees(gyms)

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Gimnasios" description="Todos los gimnasios que usan el sistema." actions={<CreateGymDialog />} />

      <section aria-label="Totales" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Gimnasios activos" value={`${gyms.filter((g) => g.status === 'active').length} de ${gyms.length}`} />
        <Metric label="Alumnos en total" value={gyms.reduce((sum, g) => sum + g.students, 0)} />
        <Metric label="Abono mensual" value={fees.length ? fees.map(([currency, total]) => formatMoney(total, currency)).join(' + ') : '—'} />
        <Metric label="Abonos vencidos" value={gyms.filter((g) => g.overdue).length} />
      </section>

      <GymsTable gyms={gyms} />
      <SelfServiceSwitch initial={allow_self_service} />
    </div>
  )
}
