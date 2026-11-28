'use client'

import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { SignIn, SignOutButton, SignUp, UserButton, useAuth, useUser } from '@clerk/nextjs'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, HeartPulse, Lock, LogOut, ShieldCheck, Stethoscope, UserRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { EcgTrace } from '@/components/ecg-trace'
import BeatingHeart from '@/components/heart/beating'
import { SetupList, useSetupIssues } from '@/components/setup-help'
import { Loading } from '@/components/ui/ecg-loader'
import { EASE } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import PerspectiveGrid from '@/components/ui/perspective-grid'
import { cn } from '@/lib/cn'
import { useMe } from '@/lib/data'
import { AREAS, areaOfPath, areasFor, type Area } from '@/lib/roles'

const ROLES = [
  { id: 'patient', label: 'Patient', hint: 'Follow your own heart and vitals', icon: UserRound },
  { id: 'doctor', label: 'Doctor', hint: 'Care for the patients assigned to you', icon: Stethoscope },
  { id: 'admin', label: 'Admin', hint: 'Run monitoring, access and records', icon: ShieldCheck },
] as const

// the widget fills the card instead of keeping its own narrow width
const CLERK = { elements: {
  rootBox: { width: '100%' }, cardBox: { width: '100%', maxWidth: '100%', overflow: 'visible' }, card: { padding: '8px 2px', gap: '16px', overflow: 'visible' },
  header: { display: 'none' },
} }

export default function AuthShell({ mode }: { mode: 'sign-in' | 'sign-up' }) {
  const router = useRouter()
  const { isLoaded, isSignedIn } = useAuth()
  const [role, setRole] = useState<Area | null>(null)
  const [to, setTo] = useState<string | null>(null)
  // a link to a panel (or the page that asked for sign-in) says where to go afterwards
  useEffect(() => {
    const query = new URLSearchParams(window.location.search)
    const asked = query.get('redirect_url')
    if (asked) {
      try {
        const url = new URL(asked, window.location.origin)
        if (url.origin === window.location.origin && areaOfPath(url.pathname)) setTo(url.pathname)
      } catch { /* not an address */ }
    }
    setRole(AREAS.find((a) => a === query.get('as')) ?? null)
  }, [])
  const search = new URLSearchParams({ ...(role ? { as: role } : {}), ...(to ? { to } : {}) }).toString()
  const after = search ? `/start?${search}` : '/start'

  return (
    <div className="relative grid min-h-screen lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <motion.aside initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }} className="swirl sticky top-3 m-3 mr-0 hidden h-[calc(100svh-1.5rem)] flex-col rounded-[32px] p-8 lg:flex">
        <div className="flex items-center gap-3">
          <Image src="/logo/mark.png" alt="" width={46} height={46} priority className="rounded-full" />
          <span className="font-display text-xl font-extrabold">Guardian <span className="text-mint">Pulse</span></span>
        </div>
        <div className="relative min-h-0 flex-1">
          <BeatingHeart className="absolute inset-0 size-full" />
        </div>
        <h1 className="max-w-md text-4xl leading-[1.04] font-extrabold xl:text-5xl">Your heart is talking. <span className="text-mint">We listen.</span></h1>
        <p className="mt-3 max-w-md text-beige">Live heart rhythm for patients and their care teams, with help one tap away.</p>
        <div aria-hidden="true"><EcgTrace state="live" bpm={64} dark className="mt-5 !h-20" /></div>
      </motion.aside>

      <main className="relative flex items-center justify-center overflow-hidden px-4 py-8">
        <div className="pointer-events-none absolute inset-0"><PerspectiveGrid className="h-full" gridSize={34} /><div className="aurora absolute inset-0" /></div>
        <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.1, ease: EASE }} className="glass relative w-full max-w-[460px] p-5 sm:p-7">
          <div className="flex items-center justify-between">
            <LiquidButton variant="ghost" size="sm" onClick={() => router.push('/')}><ArrowLeft className="size-4" />Home</LiquidButton>
            <Image src="/logo/mark.png" alt="Guardian Pulse" width={40} height={40} className="rounded-full lg:hidden" />
          </div>
          <h2 className="mt-4 text-center text-3xl font-bold">{isSignedIn ? 'You’re signed in' : mode === 'sign-in' ? 'Welcome back' : 'Create your account'}</h2>

          {!isLoaded ? <Loading /> : isSignedIn ? <SignedIn picked={role} to={to} /> : (<>
            <p className="mt-1 text-center text-sm text-muted">Continue to open your panel</p>
            <div role="radiogroup" aria-label="Panel" className="mt-5 grid grid-cols-3 gap-1.5 rounded-[22px] bg-paper/60 p-1.5">
              {ROLES.map((r) => (
                <button key={r.id} type="button" role="radio" aria-checked={role === r.id} onClick={() => setRole(role === r.id ? null : r.id)}
                  className={cn('relative flex min-h-[76px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl text-sm font-bold transition-colors', role === r.id ? 'text-card' : 'text-muted hover:text-ink')}>
                  {role === r.id && <motion.span layoutId="auth-role" className="green-card absolute inset-0 rounded-2xl shadow-lg" transition={{ type: 'spring', bounce: 0.18, duration: 0.5 }} />}
                  <r.icon className="relative size-6" /><span className="relative">{r.label}</span>
                </button>
              ))}
            </div>
            <p className="mt-2.5 text-center text-[13px] text-muted">{ROLES.find((r) => r.id === role)?.hint ?? 'Your own panel opens. Pick one only to ask for it.'}</p>
            <AnimatePresence>
              {role && role !== 'patient' && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                  <p className="mt-3 flex items-start gap-2.5 rounded-2xl bg-night px-4 py-3 text-xs text-beige">
                    <Lock className="mt-px size-4 shrink-0" />Staff panels open for approved accounts. New to the team? Signing in sends your request to an administrator.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
            <div className="mt-4 min-h-[320px]">
              {mode === 'sign-in'
                ? <SignIn key={after} forceRedirectUrl={after} signUpForceRedirectUrl={after} appearance={CLERK} />
                : <SignUp key={after} forceRedirectUrl={after} signInForceRedirectUrl={after} appearance={CLERK} />}
            </div>
          </>)}
        </motion.div>
      </main>
    </div>
  )
}

/**
 * Never mount the sign-in widget for a signed-in person: it renders nothing and redirects by itself,
 * which loops forever when the server does not accept the session.
 */
function SignedIn({ picked, to }: { picked: Area | null; to: string | null }) {
  const router = useRouter()
  const { user } = useUser()
  const { data: me, error } = useMe()
  const issues = useSetupIssues(error)
  const first = picked ?? areaOfPath(to)
  // the panel asked for comes first
  const areas = me ? [...areasFor(me.role)].sort((a, b) => Number(b === first) - Number(a === first)) : first ? [first] : []

  return (
    <div className="mt-5 space-y-5">
      <div className="well flex items-center gap-3 p-3">
        <UserButton />
        <span className="min-w-0"><b className="block truncate text-sm">{user?.fullName ?? 'Your account'}</b><span className="block truncate text-xs text-muted">{user?.primaryEmailAddress?.emailAddress}</span></span>
      </div>
      {!!issues?.length && <SetupList issues={issues} />}
      <div className="grid gap-2.5">
        {areas.map((area, i) => {
          const r = ROLES.find((x) => x.id === area)!
          return (
            <LiquidButton key={area} variant={i === 0 ? 'solid' : 'default'} size="lg" className="w-full" onClick={() => router.push(`/start?${new URLSearchParams({ as: area, ...(to && area === areaOfPath(to) ? { to } : {}) })}`)}>
              <r.icon className="size-5" />Open {r.label.toLowerCase()} panel<ArrowRight className="size-4" />
            </LiquidButton>
          )
        })}
        {!me && !areas.length && <LiquidButton variant="solid" size="lg" className="w-full" onClick={() => router.push('/start')}>Open my panel<ArrowRight className="size-4" /></LiquidButton>}
        {!me && !error && <p className="flex items-center justify-center gap-2 text-xs text-muted"><HeartPulse className="gp-beat size-4 text-red" />Checking which panels you can open</p>}
        <SignOutButton redirectUrl="/sign-in"><LiquidButton variant="ghost" className="w-full"><LogOut className="size-4" />Use another account</LiquidButton></SignOutButton>
      </div>
    </div>
  )
}
