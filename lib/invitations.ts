import type { SupabaseClient } from '@supabase/supabase-js'
import type { AppRole } from '@/lib/domain'

export type InviteResult =
  | { kind: 'invited'; link: string }
  | { kind: 'has_account'; userId: string; fullName: string; inGym: boolean }
  | { kind: 'already_member' }
  | { kind: 'failed'; error: string }

/**
 * Creates an account, attaches it to a gym and returns a one-time link. Server only: `admin` is the service-role client
 * and the caller must have checked permissions. If the person was already invited to THIS gym and never signed in,
 * a new link is returned. Accounts that already existed are never modified nor deleted here.
 */
export async function inviteToGym(
  admin: SupabaseClient,
  input: { email: string; fullName: string; gymId: string; role: AppRole; origin: string },
): Promise<InviteResult> {
  const { email, fullName, gymId, role, origin } = input

  const { data: existing, error: lookupError } = await admin
    .from('profiles')
    .select('id, gym_id, full_name')
    .eq('email', email)
    .limit(1)
    .maybeSingle<{ id: string; gym_id: string | null; full_name: string }>()
  if (lookupError) {
    console.error('[invite] lookup failed:', lookupError.code, lookupError.message)
    return { kind: 'failed', error: 'No se pudo crear la invitación' }
  }
  if (existing && existing.gym_id !== gymId) {
    return { kind: 'has_account', userId: existing.id, fullName: existing.full_name, inGym: existing.gym_id !== null }
  }
  if (existing) {
    const { data, error } = await admin.auth.admin.getUserById(existing.id)
    if (error || !data.user) return { kind: 'failed', error: 'No se pudo crear la invitación' }
    if (data.user.last_sign_in_at) return { kind: 'already_member' }
  }

  const { data: link, error: linkError } = await admin.auth.admin.generateLink({
    type: 'invite',
    email,
    options: { data: { full_name: fullName } },
  })
  if (linkError || !link?.user || !link.properties?.hashed_token) {
    if (linkError?.code === 'email_exists' || linkError?.code === 'user_already_exists') {
      return { kind: 'failed', error: 'Ese email ya tiene una cuenta.' }
    }
    console.error('[invite] generateLink failed:', linkError?.code, linkError?.message)
    return { kind: 'failed', error: 'No se pudo crear la invitación' }
  }

  if (!existing) {
    const { error: attachError } = await admin.rpc('admin_attach_member', { p_user: link.user.id, p_gym: gymId, p_role: role })
    if (attachError) {
      // The account was created a moment ago by this same call: don't leave it orphaned.
      await admin.auth.admin.deleteUser(link.user.id)
      console.error('[invite] admin_attach_member failed:', attachError.code, attachError.message)
      return { kind: 'failed', error: 'No se pudo asociar la cuenta al gimnasio' }
    }
  }

  const params = new URLSearchParams({ token_hash: link.properties.hashed_token, type: 'invite', next: '/auth/reset-password' })
  return { kind: 'invited', link: `${origin}/auth/confirm?${params}` }
}
