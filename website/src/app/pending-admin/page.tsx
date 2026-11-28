'use client'

import { SignOutButton } from '@clerk/nextjs'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { Clock, LogOut, ShieldCheck, ShieldX, UserRound } from 'lucide-react'
import { useEffect } from 'react'
import { ago } from '@/components/staff/parts'
import { EcgLoader, Pulse } from '@/components/ui/ecg-loader'
import SetupScreen from '@/components/setup-help'
import { Badge } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import PerspectiveGrid from '@/components/ui/perspective-grid'
import { useMe, useRequests } from '@/lib/data'
import { homeFor } from '@/lib/roles'

export default function PendingAccess() {
  const router = useRouter()
  const { data: me, error } = useMe()
  const { data: requests } = useRequests()
  const request = requests?.find((r) => r.user_id === me?.id)
  const approved = me?.role === 'admin' || me?.role === 'doctor'
  const declined = me?.role === 'patient' && request?.status === 'rejected'

  // the page updates itself the moment an administrator decides
  useEffect(() => {
    if (!approved || !me) return
    const t = setTimeout(() => router.push(homeFor(me.role)), 2000)
    return () => clearTimeout(t)
  }, [approved, me, router])

  if (error || me === null) return <SetupScreen error={error} />
  if (!me) return <EcgLoader note="Checking your request" />

  const view = approved
    ? { icon: ShieldCheck, color: 'text-green', title: 'Access approved', text: 'Opening your panel…' }
    : declined
      ? { icon: ShieldX, color: 'text-red', title: 'Request declined', text: 'Your staff access request was not approved. You can keep using Guardian Pulse as a patient.' }
      : { icon: Clock, color: 'text-bronze', title: 'Waiting for approval', text: 'An administrator will review your request. This page changes by itself when they do.' }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div className="pointer-events-none fixed inset-0"><PerspectiveGrid className="h-full" gridSize={32} /><div className="aurora absolute inset-0" /></div>
      <motion.main key={view.title} initial={{ opacity: 0, y: 24, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} className="glass relative w-full max-w-lg p-7 text-center sm:p-9">
        <Image src="/logo/mark.png" alt="Guardian Pulse" width={72} height={72} className="mx-auto rounded-2xl bg-[#f4eee2] p-1" />
        <view.icon className={`mx-auto mt-6 size-12 ${view.color} ${!approved && !declined ? 'gp-blink' : ''}`} />
        <h1 className="mt-4 text-2xl font-semibold">{view.title}</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm text-muted">{view.text}</p>
        <Pulse className="mt-3 h-12" />
        {request && !approved && !declined && (
          <dl className="well mt-3 space-y-2.5 p-4 text-sm">
            <div className="flex items-center justify-between"><dt className="text-muted">Asked for</dt><dd><Badge tone="beige" live>{request.requested_role} access</Badge></dd></div>
            <div className="flex justify-between"><dt className="text-muted">Sent</dt><dd className="font-mono text-xs">{ago(request.requested_at)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">Account</dt><dd className="truncate text-xs">{me.email}</dd></div>
          </dl>
        )}
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <LiquidButton variant="solid" onClick={() => router.push('/patient')}><UserRound className="size-4" />Continue as patient</LiquidButton>
          <SignOutButton redirectUrl="/"><LiquidButton variant="ghost"><LogOut className="size-4" />Sign out</LiquidButton></SignOutButton>
        </div>
      </motion.main>
    </div>
  )
}
