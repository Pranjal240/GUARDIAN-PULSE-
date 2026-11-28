import { redirect } from 'next/navigation'
import { AREAS, areaOfPath, destination } from '@/lib/roles'
import { dbReady, syncAccount } from '@/lib/session'
import { NotConnected } from '@/components/not-connected'

export const dynamic = 'force-dynamic'

/** Where every sign-in lands: apply the access rules, then open the picked panel if this account may. */
export default async function Start({ searchParams }: { searchParams: Promise<{ as?: string; to?: string }> }) {
  if (!dbReady) return <NotConnected />
  const { as, to } = await searchParams
  const picked = AREAS.find((a) => a === as)
  // only a panel the person chose by hand asks for staff access; following a link does not
  const role = await syncAccount(picked ?? 'patient')
  redirect(destination(role, picked ?? areaOfPath(to), to))
}
