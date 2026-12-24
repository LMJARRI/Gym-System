export type GymStatus = 'active' | 'suspended'

export type PlatformGymRow = {
  id: string
  name: string
  status: GymStatus
  currency: string
  created_at: string
  plan_name: string | null
  monthly_fee: number | null
  fee_currency: string
  paid_until: string | null
  overdue: boolean
  students: number
  owners: number
  owner_name: string | null
  owner_email: string | null
  memberships_active: number
  income_month: number
  last_access_on: string | null
}

export type PlatformOverview = { allow_self_service: boolean; gyms: PlatformGymRow[] }

export type PlatformOwner = { id: string; full_name: string; email: string | null; account_status: 'active' | 'inactive'; pending: boolean }

export type PlatformGym = {
  id: string
  name: string
  status: GymStatus
  timezone: string
  currency: string
  join_code: string
  phone: string | null
  contact_email: string | null
  address: string | null
  created_at: string
  plan_name: string | null
  monthly_fee: number | null
  fee_currency: string
  paid_until: string | null
  overdue: boolean
  notes: string | null
  suspend_reason: string | null
  students: number
  teachers: number
  staff: number
  memberships_active: number
  income_month: number
  attendance_30d: number
  last_access_at: string | null
  owners: PlatformOwner[]
}

export type GymFilter = 'todos' | 'activos' | 'vencidos' | 'suspendidos' | 'sin_dueno'

export function filterGyms(gyms: PlatformGymRow[], query: string, filter: GymFilter): PlatformGymRow[] {
  const q = normalize(query)
  return gyms.filter((g) => {
    if (filter === 'activos' && g.status !== 'active') return false
    if (filter === 'suspendidos' && g.status !== 'suspended') return false
    if (filter === 'vencidos' && !g.overdue) return false
    if (filter === 'sin_dueno' && g.owners > 0) return false
    return !q || normalize(`${g.name} ${g.owner_name ?? ''} ${g.owner_email ?? ''}`).includes(q)
  })
}

function normalize(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
}

/** What the platform charges per month, one total per currency (they can't be added together). Suspended gyms don't count. */
export function monthlyFees(gyms: PlatformGymRow[]): [currency: string, total: number][] {
  const totals = new Map<string, number>()
  for (const g of gyms) {
    const fee = Number(g.monthly_fee ?? 0)
    if (g.status === 'active' && fee > 0) totals.set(g.fee_currency, (totals.get(g.fee_currency) ?? 0) + fee)
  }
  return [...totals].sort((a, b) => b[1] - a[1])
}

const ERRORS: Record<string, string> = {
  forbidden: 'No tenés permiso para esta acción.',
  invalid_name: 'El nombre debe tener entre 2 y 120 caracteres.',
  invalid_currency: 'La moneda debe tener 3 letras, por ejemplo ARS.',
  invalid_timezone: 'Elegí una zona horaria válida.',
  invalid_amount: 'El monto no es válido.',
  reason_required: 'Indicá un motivo.',
  not_found: 'No se encontró el gimnasio.',
}

export function platformErrorMessage(message: string | undefined) {
  const key = Object.keys(ERRORS).find((k) => message?.includes(k))
  return key ? ERRORS[key] : 'No se pudo completar la operación.'
}
