import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { inviteToGym } from '@/lib/invitations'
import { isUuid, siteUrl } from '@/lib/mercadopago'

const NO_STORE = { 'Cache-Control': 'no-store' }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const fail = (status: number, error: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ error, ...extra }, { status, headers: NO_STORE })

/** Platform admin only. Invites (or, once confirmed, attaches an existing account as) the owner of a gym. */
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return fail(401, 'No autenticado')
  const { data: allowed } = await supabase.rpc('is_platform_admin')
  if (allowed !== true) return fail(403, 'Sin permiso')

  const body = (await request.json().catch(() => null)) as
    | { gym_id?: unknown; email?: unknown; full_name?: unknown; attach_existing?: unknown }
    | null
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const fullName = typeof body?.full_name === 'string' ? body.full_name.trim().slice(0, 120) : ''
  const gymId = body?.gym_id
  if (!isUuid(gymId)) return fail(400, 'Gimnasio inválido')
  if (!EMAIL_RE.test(email) || email.length > 254) return fail(400, 'Email inválido')
  if (fullName.length < 2) return fail(400, 'Ingresá el nombre')

  const admin = createAdminClient()
  const result = await inviteToGym(admin, { email, fullName, gymId, role: 'owner', origin: siteUrl(request.nextUrl.origin) })
  switch (result.kind) {
    case 'invited':
      return NextResponse.json({ ok: true, link: result.link, emailed: result.emailed }, { headers: NO_STORE })
    case 'already_member':
      return fail(409, 'Esa persona ya es parte de este gimnasio. Otro dueño puede cambiarle el rol desde Configuración.')
    case 'failed':
      return fail(500, result.error)
    case 'has_account': {
      if (result.inGym) return fail(409, 'Ese email ya pertenece a otro gimnasio. Usá otro email.')
      // Accounts created before emails were verified may not belong to the real owner of the address.
      if (body?.attach_existing !== true) {
        return fail(409, 'Ya existe una cuenta con ese email.', { existing_name: result.fullName || 'Sin nombre' })
      }
      const { error } = await admin.rpc('admin_attach_member', { p_user: result.userId, p_gym: gymId, p_role: 'owner' })
      if (error) {
        console.error('[platform/owners] attach failed:', error.code, error.message)
        return fail(500, 'No se pudo asociar la cuenta al gimnasio')
      }
      return NextResponse.json({ ok: true, link: null }, { headers: NO_STORE })
    }
  }
}
