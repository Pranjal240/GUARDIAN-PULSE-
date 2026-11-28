'use client'

// Shown instead of a blank page when a signed-in person cannot reach their data: what is wrong, how to fix it.
import { SignOutButton, useAuth } from '@clerk/nextjs'
import { Clock, Database, KeyRound, LogOut, RotateCw, TriangleAlert, UserRoundPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Loading } from '@/components/ui/ecg-loader'
import LiquidButton from '@/components/ui/liquid-button'
import { setupIssues, type SetupIssue } from '@/lib/setup'

// the publishable key names the sign-in domain the database has to trust
const CLERK_DOMAIN = (() => {
  try { return atob((process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? '').split('_')[2] ?? '').replace(/\$$/, '') } catch { return '' }
})()
const DEV = process.env.NODE_ENV === 'development'

function claims(token: string): { iat?: number; role?: string } {
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) } catch { return {} }
}

/** null while the session is still being inspected */
export function useSetupIssues(error?: string) {
  const { getToken, isSignedIn } = useAuth()
  const [issues, setIssues] = useState<SetupIssue[] | null>(null)
  useEffect(() => {
    if (!isSignedIn) return
    let alive = true
    getToken({ skipCache: true })
      .catch(() => null)
      .then((token) => {
        const c = token ? claims(token) : {}
        if (alive) setIssues(setupIssues({ now: Date.now(), issuedAt: c.iat, claimRole: c.role, error }))
      })
    return () => { alive = false }
  }, [isSignedIn, error, getToken])
  return issues
}

const span = (minutes: number) => {
  const m = Math.abs(minutes), h = Math.floor(m / 60)
  return h ? `${h} h ${m % 60} min` : `${m} min`
}

function describe(issue: SetupIssue) {
  if (issue.id === 'clock') return {
    icon: Clock,
    title: `This device’s clock is ${span(issue.minutes)} ${issue.minutes < 0 ? 'behind' : 'ahead'}`,
    steps: ['On Windows open Settings → Time & language → Date & time.', 'Turn on “Set time automatically”, then press “Sync now”.', 'Reload this page.'],
  }
  if (!DEV) return { icon: Database, title: 'The care system is still being set up', steps: ['Please try again a little later.'] }
  if (issue.id === 'claim') return {
    icon: KeyRound,
    title: 'Sign-ins are not marked for the database yet',
    steps: ['Open dashboard.clerk.com/setup/supabase and choose this application.', `Pick the instance that owns ${CLERK_DOMAIN} (a test key means Development, not Production), then press Activate.`, 'Sign out here, then sign in again.'],
  }
  return {
    icon: Database,
    title: 'The database does not trust the sign-in service yet',
    steps: ['Open the Supabase dashboard → Authentication → Sign In / Providers → Third-party auth.', `Press Add provider → Clerk and enter the domain https://${CLERK_DOMAIN}. A Clerk entry with a different domain (such as the live site’s) does not count.`, 'Reload this page.'],
  }
}

export function SetupList({ issues }: { issues: SetupIssue[] }) {
  return (
    <ul className="space-y-3 text-left">
      {issues.map((issue) => {
        const d = describe(issue)
        return (
          <li key={issue.id} role="alert" className="rounded-2xl border border-red/30 bg-red/[0.07] p-4">
            <p className="flex items-start gap-2.5 font-bold text-blood"><d.icon className="mt-0.5 size-5 shrink-0" />{d.title}</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm break-words text-ink/80">{d.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          </li>
        )
      })}
    </ul>
  )
}

/** Full-page version for the panels. `error` is the failed request, if there was one. */
export default function SetupScreen({ error }: { error?: string }) {
  const issues = useSetupIssues(error)
  if (issues === null) return <div className="grid min-h-screen place-items-center"><Loading /></div>
  const missing = !error && !issues.length
  const Icon = missing ? UserRoundPlus : TriangleAlert
  return (
    <main className="aurora grid min-h-screen place-items-center px-4 py-10">
      <div className="glass w-full max-w-lg p-6 text-center sm:p-8">
        <span className="red-card mx-auto grid size-16 place-items-center rounded-3xl"><Icon className="size-8" /></span>
        <h1 className="mt-4 text-2xl font-bold">{missing ? 'Finish setting up your account' : 'We couldn’t open your panel'}</h1>
        <p className="mt-2 mb-5 text-sm text-muted">{missing ? 'You are signed in, but your record is not ready yet.' : issues.length ? 'You are signed in. Here is what is stopping the data.' : error}</p>
        {!!issues.length && <SetupList issues={issues} />}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <LiquidButton variant="solid" onClick={() => (missing ? window.location.assign('/start') : window.location.reload())}><RotateCw className="size-4" />{missing ? 'Set up now' : 'Try again'}</LiquidButton>
          <SignOutButton redirectUrl="/"><LiquidButton><LogOut className="size-4" />Sign out</LiquidButton></SignOutButton>
        </div>
      </div>
    </main>
  )
}
