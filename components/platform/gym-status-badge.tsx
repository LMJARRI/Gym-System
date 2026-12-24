import type { GymStatus } from '@/lib/platform'
import { Badge } from '@/components/ui/badge'

export function GymStatusBadge({ status, overdue }: { status: GymStatus; overdue: boolean }) {
  if (status === 'suspended') return <Badge variant="destructive">Suspendido</Badge>
  if (overdue) return <Badge variant="destructive">Abono vencido</Badge>
  return <Badge variant="secondary">Activo</Badge>
}
