import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { GYM_COLUMNS, PROFILE_COLUMNS, type AppRole, type Gym, type Profile } from '@/lib/domain'

export const getSession = cache(async () => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  const { data: profile } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', user.id)
    .maybeSingle<Profile>()

  let gym: Gym | null = null
  if (profile?.gym_id) {
    const { data, error } = await supabase
      .from('gyms')
      .select(GYM_COLUMNS)
      .eq('id', profile.gym_id)
      .maybeSingle<Gym>()
    // Without this, a connection error would look like a suspended gym.
    if (error) throw new Error(`No se pudo cargar el gimnasio: ${error.message}`)
    gym = data
  }

  return { supabase, user, profile, gym }
})

export const isPlatformAdmin = cache(async () => {
  const session = await getSession()
  if (!session) return false
  const { data } = await session.supabase.rpc('is_platform_admin')
  return data === true
})

/** Requires the person who runs the whole platform. The database functions check it again on every call. */
export async function requirePlatformAdmin() {
  const session = await getSession()
  if (!session) redirect('/auth/login')
  if (!(await isPlatformAdmin())) redirect('/app')
  return session
}

/** Requires a signed-in user who belongs to a gym, optionally with one of the given roles. */
export async function requireMember(roles?: AppRole[]) {
  const session = await getSession()
  if (!session) redirect('/auth/login')
  const { profile, gym } = session
  if (!profile?.gym_id) redirect((await isPlatformAdmin()) ? '/plataforma' : '/onboarding')
  if (profile.account_status === 'inactive') redirect('/cuenta-inactiva')
  // The database hides the gym from its own members while it is suspended.
  if (!gym) redirect((await isPlatformAdmin()) ? '/plataforma' : '/gimnasio-suspendido')
  if (roles && !roles.includes(profile.role)) redirect('/app')
  return { ...session, profile, gym }
}
