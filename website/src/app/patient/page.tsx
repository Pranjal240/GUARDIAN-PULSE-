'use client'

import { UserButton } from '@clerk/nextjs'
import Image from 'next/image'
import { AnimatePresence, motion } from 'framer-motion'
import { Activity, AudioLines, Check, Cpu, Droplets, Gauge as GaugeIcon, HeartPulse, LifeBuoy, MessageSquare, Phone, Pill, PowerOff, Save, Shield, Siren, Stethoscope, UserRound, Wind, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { CareTeam, Contacts, Devices } from '@/components/care'
import { EmergencyCenter, ReadyCheck, shareLocation } from '@/components/emergency'
import { Chat } from '@/components/chat'
import PanelSwitch from '@/components/panel-switch'
import MobileNav from '@/components/mobile-nav'
import GuardianAI, { AssistantButton, openAssistant } from '@/components/ai/launcher'
import ProfilePhoto from '@/components/profile-photo'
import SetupScreen from '@/components/setup-help'
import { EcgTrace } from '@/components/ecg-trace'
import { LiveSweepECG } from '@/components/live-sweep-ecg'
import { Gauge, Trend } from '@/components/ui/charts'
import { EcgLoader, Loading } from '@/components/ui/ecg-loader'
import { Badge, Card, Empty, Head, Problem, Segment } from '@/components/ui/glass'
import GlassDock from '@/components/ui/glass-dock'
import LiquidButton from '@/components/ui/liquid-button'
import PerspectiveGrid from '@/components/ui/perspective-grid'
import { Diagnostics, FEED, VitalGrid, bpmTone, liveTrendPoints, readFeed, useNow } from '@/components/vitals'
import { ALERT } from '@/components/alert-meta'
import { cn } from '@/lib/cn'
import { actions, supabase, useAlerts, useMe, useMedications, useReadings, type Patient } from '@/lib/data'
import { bpmStatus } from '@/lib/vitals'

const TIPS = [
  { icon: Droplets, tip: 'Stay hydrated: aim for about 8 glasses of water today.' },
  { icon: Shield, tip: 'Keep your Guardian Pulse device charged above 20% for uninterrupted monitoring.' },
  { icon: Wind, tip: 'Five minutes of slow breathing can bring your stress and panic scores down.' },
  { icon: GaugeIcon, tip: 'Change posture gradually; sudden movements affect balance.' },
]
const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
const today = () => new Date().toLocaleDateString('en-CA')

export default function PatientPage() {
  const { data: me, error } = useMe()
  if (error || me === null) return <SetupScreen error={error} />
  if (!me) return <EcgLoader note="Opening your health panel" />
  return <Panel me={me} />
}

function Panel({ me }: { me: Patient }) {
  const now = useNow()
  const { state, vitals } = readFeed(me, now)
  const [range, setRange] = useState<'1' | '24' | '168'>('1')
  const { data: readings } = useReadings(me.id, Number(range))
  const { data: alerts } = useAlerts(me.id)
  const [camera, setCamera] = useState(false)
  const [sending, setSending] = useState(false)
  // a connected ECG monitor decides the heart rate shown here; undefined means none is connected
  const [measured, setMeasured] = useState<number | null | undefined>(undefined)
  const monitor = measured !== undefined
  const [since, setSince] = useState(0) // when this connection began
  const onReading = useCallback((v: number | null | undefined) => {
    setMeasured(v)
    setSince((s) => (v === undefined ? 0 : s || Date.now()))
  }, [])
  const bpm = monitor ? measured : vitals?.bpm ?? null
  const tone = bpmTone(bpm, me)
  const status = bpm ? { normal: 'Normal', warning: 'Elevated', critical: 'Critical' }[bpmStatus(bpm, me)] : monitor ? 'Reading signal' : FEED[state].label

  // presence, so the care team can see who has the panel open
  useEffect(() => {
    const beat = async () => {
      if (document.hidden) return
      await supabase().from('profiles').update({ last_active: new Date().toISOString() }).eq('id', me.id)
      fetch('/api/telemetry/tick', { method: 'POST' }).catch(() => null)
    }
    beat()
    const t = setInterval(beat, 20_000)
    return () => clearInterval(t)
  }, [me.id])

  const ask = async (kind: 'support_request' | 'emergency_sos') => {
    if (sending) return
    setSending(true)
    const sos = kind === 'emergency_sos'
    const ok = await actions.requestHelp(kind)
    setSending(false)
    if (!ok) { if (sos) toast.error('SOS did not send. Call 112 now.', { duration: 8000 }); return }
    // an SOS is handled by the emergency centre (camera, location, calls), as any alarm is
    if (!sos) shareLocation(me.id, false)
    toast.success(sos ? 'Emergency SOS sent to your care team' : 'Support requested. Your care team has been told.', { duration: 5000 })
    go(sos ? 'top' : 'chat')
  }

  return (
    <div className="relative min-h-screen overflow-x-clip pb-28">
      <div className="pointer-events-none fixed inset-0 -z-10"><PerspectiveGrid className="h-full" gridSize={34} /><div className="aurora absolute inset-0" /></div>

      <header className="sticky top-0 z-30 px-3 pt-3 max-sm:px-0 max-sm:pt-0">
        <div className="glass mx-auto flex max-w-7xl items-center gap-3 !rounded-full py-2 pr-3 pl-2 max-sm:!rounded-t-none max-sm:!rounded-b-[28px] max-sm:pl-3">
          <span className="grid size-10 place-items-center overflow-hidden rounded-full bg-[#f4eee2]"><Image src="/logo/mark.png" alt="Guardian Pulse" width={38} height={38} /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display font-extrabold">Guardian <span className="text-green">Pulse</span></p>
            <p className="truncate text-xs text-muted">{new Date(now).toLocaleString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p>
          </div>
          <span className="hidden shrink-0 md:block"><Badge tone={FEED[state].tone} live={state === 'live' || state === 'calculating'}>{state === 'live' ? 'Monitoring' : state === 'off' ? 'Monitoring paused' : FEED[state].label}</Badge></span>
          <span className="hidden shrink-0 sm:block"><PanelSwitch role={me.role} current="patient" /></span>
          <AssistantButton className="!size-11" />
          <span className="flex size-10 shrink-0 items-center justify-center"><UserButton /></span>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-3 pt-2 empty:hidden sm:hidden"><PanelSwitch role={me.role} current="patient" className="!bg-card shadow-sm" /></div>

      <main id="top" className="mx-auto max-w-7xl space-y-4 px-3 pt-5">
        <EmergencyCenter me={me} camera={camera} setCamera={setCamera} />
        <AnimatePresence>
          {!monitor && (state === 'off' || state === 'nosignal') && (
            <motion.div role="status" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <div className="glass flex flex-wrap items-center gap-3 !border-red/40 p-4">
                <span className="grid size-11 place-items-center rounded-2xl bg-red/15 text-red"><PowerOff className="size-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-red">{state === 'off' ? 'Monitoring has not started' : 'No signal from your medical kit'}</p>
                  <p className="text-xs text-muted">{state === 'off' ? 'Connect your ECG monitor, or wait for your doctor or admin to switch monitoring on. SOS and support still work.' : 'Heart and vital readings are unavailable right now. SOS and support still work.'}</p>
                </div>
                <LiquidButton size="sm" onClick={() => ask('support_request')}><LifeBuoy className="size-4" />Get support</LiquidButton>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
            <h1 className="text-3xl font-bold sm:text-5xl">Hello, <span className="text-green">{me.name.split(' ')[0]}</span></h1>
            <p className="mt-1 text-sm text-muted">{state === 'live' ? 'Your vitals are updating live.' : 'Your health panel is ready.'}</p>
          </motion.div>
          <div className="flex flex-wrap gap-2 max-sm:grid max-sm:w-full max-sm:grid-cols-2 max-sm:gap-3 max-sm:[&>*]:h-14">
            <LiquidButton disabled={sending} onClick={() => ask('support_request')}><LifeBuoy className="size-4" />Support</LiquidButton>
            <LiquidButton variant="destructive" size="lg" disabled={sending} onClick={() => ask('emergency_sos')} className="!bg-red" textColor="#ffffff" fillColor="#8f2424" activeTextColor="#ffffff"><Siren className="size-5" />Emergency SOS</LiquidButton>
          </div>
        </div>

        <div id="vitals" className="grid scroll-mt-24 gap-4 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
          <Card className="beige-card flex flex-col items-center justify-center">
            <Gauge value={bpm} min={40} max={160} unit="beats per minute" caption="Heart rate" tone={tone} />
            <Badge tone={tone} live={!!bpm}>{status}</Badge>
          </Card>
          <VitalGrid vitals={vitals} state={state} />
        </div>

        <div id="ecg" className="grid scroll-mt-24 gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Card>
            <Head title="Heart rhythm" sub={monitor ? 'Measured by your ECG monitor' : me.ecg_stream_enabled ? 'Continuous rhythm telemetry active' : 'Connect a sensor over Bluetooth or Wi-Fi, or wait for your care team to start ECG streaming'}>
              <Badge tone={monitor || me.ecg_stream_enabled ? 'green' : FEED[state].tone} live={monitor || (me.ecg_stream_enabled && state === 'live')}>{monitor ? 'ECG monitor' : me.ecg_stream_enabled ? 'Live ECG' : state === 'off' ? 'Off' : 'Standby'}</Badge>
            </Head>
            <LiveSweepECG sync onReading={onReading} fallback={<EcgTrace dark monitor state={state} bpm={bpm} vitals={vitals} measured={vitals?.source === 'device' ? me.id : undefined} standby={!me.ecg_stream_enabled} standbyLabel="Waiting for sensor or clinician trigger" className="!h-64" />} />
            <div className="mt-5 mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Heart rate history</h3>
              <Segment label="History range" value={range} onChange={setRange} options={[{ id: '1', label: '1 hour' }, { id: '24', label: '24 hours' }, { id: '168', label: '7 days' }]} />
            </div>
            {readings ? <Trend points={liveTrendPoints(readings, vitals).filter((pt) => !monitor || Date.parse(pt.at) >= since)} unit="bpm" label="Heart rate history" /> : <Loading />}
          </Card>
          <Card delay={0.05}><Head title="Health analysis" sub="Current scores" /><Diagnostics vitals={vitals} /></Card>
        </div>

        <div className="defer grid gap-4 lg:grid-cols-3">
          <Medications patientId={me.id} />
          <Tips />
          <Card delay={0.1}>
            <Head title="My alerts" sub="Your recent requests" />
            {!alerts ? <Loading /> : alerts.length === 0 ? <Empty icon={Check} title="Nothing raised" text="Support and SOS requests appear here." /> : (
              <ul className="max-h-72 space-y-2 overflow-y-auto">
                {alerts.slice(0, 20).map((a) => (
                  <li key={a.id} className="well flex items-center gap-3 p-3">
                    <span className={cn('size-2 shrink-0 rounded-full', a.status === 'active' ? 'gp-blink bg-red' : 'bg-green')} />
                    <span className="min-w-0 flex-1"><b className="block truncate text-sm">{ALERT[a.type].label}</b>
                      <span className="text-xs text-muted">{new Date(a.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span></span>
                    <Badge tone={a.status === 'active' ? 'red' : 'green'}>{a.status === 'active' ? 'Open' : 'Resolved'}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="defer grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Card className="flex h-[560px] flex-col scroll-mt-24 max-sm:h-[70svh]" id="chat">
            <Head title="Care team chat" sub="Messages reach the team instantly" />
            <Chat patientId={me.id} as="patient" className="flex-1" />
          </Card>
          <Contact me={me} onCamera={() => setCamera(true)} />
        </div>

        <div className="defer grid items-start gap-4 lg:grid-cols-3">
          <Card id="team" className="scroll-mt-24"><CareTeam /></Card>
          <Card id="contacts" delay={0.05} className="scroll-mt-24"><Contacts patientId={me.id} editable /><ReadyCheck /></Card>
          <Card id="device" delay={0.1} className="scroll-mt-24"><Devices patientId={me.id} editable /></Card>
        </div>
      </main>

      <GuardianAI area="patient" me={me} />

      <MobileNav className="lg:hidden"
        tabs={[
          { title: 'Vitals', icon: HeartPulse, onClick: () => go('vitals') },
          { title: 'Rhythm', icon: Activity, onClick: () => go('ecg') },
          { title: 'SOS', icon: Siren, danger: true, onClick: () => ask('emergency_sos') },
          { title: 'Chat', icon: MessageSquare, onClick: () => go('chat') },
        ]}
        more={[
          { title: 'Care team', icon: Stethoscope, onClick: () => go('team') },
          { title: 'Contacts', icon: Phone, onClick: () => go('contacts') },
          { title: 'Medical kit', icon: Cpu, onClick: () => go('device') },
          { title: 'Medication', icon: Pill, onClick: () => go('meds') },
          { title: 'My details', icon: UserRound, onClick: () => go('details') },
          { title: 'Support', icon: LifeBuoy, onClick: () => ask('support_request') },
        ]} />

      <GlassDock className="hidden lg:block" items={[
        { title: 'Guardian AI', icon: AudioLines, onClick: () => openAssistant() },
        { title: 'Emergency SOS', icon: Siren, danger: true, onClick: () => ask('emergency_sos') },
        { title: 'Care team chat', icon: MessageSquare, onClick: () => go('chat') },
        { title: 'Vitals', icon: HeartPulse, onClick: () => go('vitals') },
        { title: 'Heart rhythm', icon: Activity, onClick: () => go('ecg') },
        { title: 'Care team', icon: Stethoscope, onClick: () => go('team') },
        { title: 'Emergency contacts', icon: Phone, onClick: () => go('contacts') },
        { title: 'Medical kit', icon: Cpu, onClick: () => go('device') },
      ]} />
    </div>
  )
}

function Medications({ patientId }: { patientId: string }) {
  const { data: meds, error } = useMedications(patientId)
  const taken = meds?.filter((m) => m.last_taken_on === today()).length ?? 0
  return (
    <Card id="meds" className="scroll-mt-24">
      <Head title="Medication" sub="Added by your care team"><Pill className="size-5 text-bronze" />{!!meds?.length && <span className="font-mono text-sm">{taken}/{meds.length}</span>}</Head>
      {error ? <Problem message={error} /> : !meds ? <Loading /> : meds.length === 0 ? <Empty icon={Pill} title="No medication listed" text="Your doctor or care team can add your schedule." /> : (
        <ul className="space-y-2">
          {meds.map((m) => {
            const done = m.last_taken_on === today()
            return (
              <li key={m.id} className="well flex items-center gap-3 p-3">
                <span className="min-w-0 flex-1"><b className={cn('block truncate text-sm', done && 'line-through opacity-60')}>{m.name}</b>
                  <span className="block truncate text-xs text-muted">{[m.time_of_day, m.dosage].filter(Boolean).join(' · ')}</span></span>
                <LiquidButton size="sm" variant={done ? 'solid' : 'default'} aria-pressed={done}
                  onClick={() => actions.takeMedication(m.id, done ? null : today())}>{done ? <><Check className="size-3.5" />Taken</> : 'Mark taken'}</LiquidButton>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

function Tips() {
  const [hidden, setHidden] = useState<number[]>([])
  const shown = TIPS.map((t, i) => ({ ...t, i })).filter((t) => !hidden.includes(t.i))
  return (
    <Card delay={0.05}>
      <Head title="Health tips" />
      <ul className="space-y-2">
        <AnimatePresence initial={false}>
          {shown.map((t) => (
            <motion.li key={t.i} layout exit={{ opacity: 0, x: 40 }} className="well flex items-start gap-3 p-3">
              <t.icon className="mt-0.5 size-4 shrink-0 text-green" /><p className="flex-1 text-sm leading-snug">{t.tip}</p>
              <LiquidButton variant="ghost" size="icon" className="!size-9 !min-h-9" aria-label="Dismiss tip" onClick={() => setHidden((h) => [...h, t.i])}><X className="size-3.5" /></LiquidButton>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      {shown.length === 0 && <LiquidButton size="sm" onClick={() => setHidden([])}>Show tips again</LiquidButton>}
    </Card>
  )
}

function Contact({ me, onCamera }: { me: Patient; onCamera: () => void }) {
  const [phone, setPhone] = useState(me.phone ?? '')
  const [busy, setBusy] = useState(false)
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    await actions.updateMe({ phone: phone.trim() }, 'Details saved')
    setBusy(false)
  }
  return (
    <Card id="details" delay={0.05} className="scroll-mt-24">
      <div className="mb-4 flex items-center gap-3">
        <ProfilePhoto size={64} />
        <div className="min-w-0"><h2 className="text-[19px] font-semibold">My details</h2><p className="truncate text-[13px] text-muted">{me.email}</p><p className="text-[11px] text-muted">Tap the photo to change it</p></div>
      </div>
      <form onSubmit={save} className="space-y-3">
        <label className="block text-xs font-semibold text-muted">Phone number
          <input className="field mt-1.5" type="tel" autoComplete="tel" maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 …" /></label>
        <LiquidButton type="submit" variant="solid" disabled={busy} className="w-full"><Save className="size-4" />Save details</LiquidButton>
      </form>
      <div className="mt-5 space-y-2 border-t border-black/10 pt-4">
        <LiquidButton variant="destructive" className="w-full" onClick={onCamera}><Siren className="size-4" />Share emergency camera</LiquidButton>
        <LiquidButton className="w-full" onClick={() => window.location.assign('tel:112')}><Phone className="size-4" />Call 112</LiquidButton>
      </div>
    </Card>
  )
}
