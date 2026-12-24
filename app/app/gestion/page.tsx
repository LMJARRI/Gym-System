import type { Metadata } from 'next'
import { requireMember } from '@/lib/session'
import { canPayOnline, mpAppConfig } from '@/lib/mercadopago'
import { GymSettingsForm } from '@/components/admin/gym-settings-form'
import { MercadoPagoLink, type MpAccountInfo } from '@/components/admin/mercadopago-link'
import { MembersManager } from '@/components/admin/members-manager'
import { InviteMemberDialog } from '@/components/admin/invite-member-dialog'
import { PageHeader } from '@/components/page-header'

export const metadata: Metadata = { title: 'Configuración' }

export default async function ManagementPage({ searchParams }: { searchParams: Promise<{ mp?: string }> }) {
  const { supabase, gym, profile } = await requireMember(['owner'])
  const [{ mp }, { data: account }] = await Promise.all([searchParams, supabase.rpc('my_gym_mp')])
  const app = mpAppConfig()
  const stored = (account as MpAccountInfo | null) ?? { connected: false }
  // A test account has to be linked again once the system charges real money.
  const mpAccount = stored.connected && app && !canPayOnline(stored) ? { ...stored, connected: false, needs_relink: true } : stored
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Configuración"
        actions={<InviteMemberDialog />}
        description={
          <>
            Código para que los alumnos se unan:{' '}
            <span className="rounded-md bg-muted px-2 py-0.5 font-mono font-bold tracking-widest text-foreground">{gym.join_code}</span>
          </>
        }
      />
      <MembersManager gymId={gym.id} ownerId={profile.id} timeZone={gym.timezone} />
      <MercadoPagoLink account={mpAccount} configured={app !== null} testMode={app?.testMode ?? true} result={mp} timeZone={gym.timezone} />
      <GymSettingsForm gym={gym} />
    </div>
  )
}
