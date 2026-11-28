'use client'

import { SignOutButton } from '@clerk/nextjs'
import { Bell, LogOut, Power, Radio, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useStaff } from '@/components/staff/shell'
import { Card, Head, Switch } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import { actions, usePatients } from '@/lib/data'
import { SUPER_ADMIN_EMAIL } from '@/lib/roles'

export default function SettingsView() {
  const { me } = useStaff()
  const { data: patients } = usePatients()
  const [desktop, setDesktop] = useState(false)
  useEffect(() => { setDesktop(localStorage.getItem('gp-desktop-alerts') === 'on' && typeof Notification !== 'undefined' && Notification.permission === 'granted') }, [])
  const toggleDesktop = async (on: boolean) => {
    if (on && (typeof Notification === 'undefined' || (await Notification.requestPermission()) !== 'granted')) {
      toast.error('Notifications are blocked in this browser')
      return
    }
    localStorage.setItem('gp-desktop-alerts', on ? 'on' : 'off')
    setDesktop(on)
  }
  const on = patients?.filter((p) => p.monitor_enabled).length ?? 0

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <Head title="Notifications" sub="On this computer"><Bell className="size-5 text-bronze" /></Head>
        <div className="well flex items-center gap-3 p-4">
          <span className="flex-1"><b className="block text-sm">Desktop alerts</b><span className="text-xs text-muted">A system notification for each new alert while the panel is open</span></span>
          <Switch on={desktop} label="Desktop alerts" onChange={toggleDesktop} />
        </div>
      </Card>
      <Card delay={0.05}>
        <Head title="Monitoring" sub={`${on} of ${patients?.length ?? 0} patients switched on`}><Power className="size-5 text-bronze" /></Head>
        <div className="flex flex-wrap gap-2">
          <LiquidButton variant="accent" onClick={() => { if (window.confirm('Turn monitoring ON for every patient?')) actions.setAllMonitors(true) }}>Turn all on</LiquidButton>
          <LiquidButton variant="destructive" onClick={() => { if (window.confirm('Turn monitoring OFF for every patient?')) actions.setAllMonitors(false) }}>Turn all off</LiquidButton>
        </div>
        <p className="mt-3 text-xs text-muted">Individual switches are on the Patients and Heart monitor pages.</p>
      </Card>
      <Card delay={0.1}>
        <Head title="Device connection" sub="Where medical kits send readings"><Radio className="size-5 text-green" /></Head>
        <dl className="space-y-3 text-sm">
          <div><dt className="text-xs text-muted">Database address</dt><dd className="well mt-1 truncate p-2.5 font-mono text-xs">{process.env.NEXT_PUBLIC_SUPABASE_URL}</dd></div>
          <div><dt className="text-xs text-muted">Tables</dt><dd className="mt-1"><code className="text-bronze">vitals</code> (latest values) and <code className="text-bronze">ecg_readings</code> (history), with <code className="text-bronze">source = &apos;device&apos;</code></dd></div>
        </dl>
        <p className="mt-3 text-xs text-muted">Write from your server with the secret key. Never put that key in a browser or app.</p>
      </Card>
      <Card delay={0.15}>
        <Head title="Account" sub={me.email ?? undefined}><ShieldCheck className="size-5 text-bronze" /></Head>
        <p className="text-sm text-muted">{me.email === SUPER_ADMIN_EMAIL ? 'Owner account: always an administrator.' : 'Administrator account.'} The owner is {SUPER_ADMIN_EMAIL}.</p>
        <SignOutButton redirectUrl="/"><LiquidButton variant="destructive" className="mt-4"><LogOut className="size-4" />Sign out</LiquidButton></SignOutButton>
      </Card>
    </div>
  )
}
