import { redirect } from 'next/navigation'
import { AREAS, destination } from '@/lib/roles'
import { dbReady, syncAccount } from '@/lib/session'
import { NotConnected } from '@/components/not-connected'

export const dynamic = 'force-dynamic'

/** Where every sign-in lands: apply the access rules, then open the picked panel if this account may. */
export default async function Start({ searchParams }: { searchParams: Promise<{ as?: string }> }) {
  if (!dbReady) return <NotConnected />
  const { as } = await searchParams
  const picked = AREAS.find((a) => a === as)
  const role = await syncAccount(picked ?? 'patient')
  redirect(destination(role, picked))
}
