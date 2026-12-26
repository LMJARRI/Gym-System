import type { Metadata } from 'next'
import Link from 'next/link'
import { requireMember } from '@/lib/session'
import { PageHeader } from '@/components/page-header'
import { PaymentsReview } from '@/components/admin/payments-review'

export const metadata: Metadata = { title: 'Pagos' }

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  const { gym } = await requireMember(['owner'])
  const { estado } = await searchParams
  const initial = ['pending', 'approved', 'rejected', 'void'].includes(estado ?? '') ? estado! : 'pending'

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Pagos" description="Abrí cada comprobante, verificá que la plata haya llegado a tu cuenta y confirmá el pago. También podés registrar pagos en efectivo. Solo los aprobados impactan en ingresos y membresías." />
      {gym.transfer_instructions?.trim() ? null : (
        <p role="status" className="rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm">
          Tus alumnos todavía no ven a dónde transferir. Cargá tu alias o CBU en{' '}
          <Link href="/app/gestion#gym-payments" className="font-semibold underline underline-offset-4">
            Configuración
          </Link>
          .
        </p>
      )}
      <PaymentsReview gymId={gym.id} currency={gym.currency} timeZone={gym.timezone} initialStatus={initial as 'pending'} />
    </div>
  )
}
