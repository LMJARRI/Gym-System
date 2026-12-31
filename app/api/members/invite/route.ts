import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { inviteToGym } from '@/lib/invitations'
import { siteUrl } from '@/lib/mercadopago'

const NO_STORE = { 'Cache-Control': 'no-store' }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const INVITABLE_ROLES = ['student', 'teacher', 'staff'] as const

/**
 * Owner-only. Creates (or re-links) an account, attaches it to the OWNER'S gym and returns a one-time
 * invitation link, which is also emailed if a provider is configured. The gym id is never taken from the body.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401, headers: NO_STORE })

  const { data: me } = await supabase
    .from('profiles')
    .select('gym_id')
    .eq('id', user.id)
    .maybeSingle<{ gym_id: string | null }>()
  // is_gym_owner is false for inactive accounts and suspended gyms.
  const { data: isOwner } = me?.gym_id ? await supabase.rpc('is_gym_owner', { p_gym: me.gym_id }) : { data: false }
  if (!me?.gym_id || !isOwner) {
    return NextResponse.json({ error: 'No tenés permiso para invitar personas' }, { status: 403, headers: NO_STORE })
  }

  const body = (await request.json().catch(() => null)) as { email?: unknown; full_name?: unknown; role?: unknown } | null
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const fullName = typeof body?.full_name === 'string' ? body.full_name.trim().slice(0, 120) : ''
  const role = INVITABLE_ROLES.find((r) => r === body?.role)

  if (!EMAIL_RE.test(email) || email.length > 254) {
    return NextResponse.json({ error: 'Email inválido' }, { status: 400, headers: NO_STORE })
  }
  if (fullName.length < 2) return NextResponse.json({ error: 'Ingresá el nombre' }, { status: 400, headers: NO_STORE })
  if (!role) return NextResponse.json({ error: 'Rol inválido' }, { status: 400, headers: NO_STORE })

  const result = await inviteToGym(createAdminClient(), { email, fullName, gymId: me.gym_id, role, origin: siteUrl(request.nextUrl.origin) })
  switch (result.kind) {
    case 'invited':
      return NextResponse.json({ ok: true, link: result.link, emailed: result.emailed }, { headers: NO_STORE })
    case 'already_member':
      return NextResponse.json({ error: 'Esa persona ya es parte del gimnasio.' }, { status: 409, headers: NO_STORE })
    case 'has_account':
      return NextResponse.json({ error: 'Ese email ya tiene una cuenta. Pedile que se una con el código del gimnasio.' }, { status: 409, headers: NO_STORE })
    case 'failed':
      return NextResponse.json({ error: result.error }, { status: 500, headers: NO_STORE })
  }
}
