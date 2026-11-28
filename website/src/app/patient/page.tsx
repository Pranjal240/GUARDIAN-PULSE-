'use client'

import { UserButton } from '@clerk/nextjs'
import Image from 'next/image'
import { AnimatePresence, motion } from 'framer-motion'
import { Activity, Check, Droplets, Gauge as GaugeIcon, HeartPulse, LifeBuoy, MessageSquare, Phone, Pill, PowerOff, Save, Settings, Shield, Siren, Wind, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { CameraBroadcast } from '@/components/camera'
import { Chat } from '@/components/chat'
import PanelSwitch from '@/components/panel-switch'
import SetupScreen from '@/components/setup-help'
import { EcgTrace } from '@/components/ecg-trace'
import { LiveSweepECG } from '@/components/live-sweep-ecg'
import { Gauge, Trend } from '@/components/ui/charts'
import { EcgLoader, Loading } from '@/components/ui/ecg-loader'
import { Badge, Card, Empty, Head, Problem, Segment } from '@/components/ui/glass'
import GlassDock from '@/components/ui/glass-dock'
import LiquidButton from '@/components/ui/liquid-button'
import PerspectiveGrid from '@/components/ui/perspective-grid'
import { Diagnostics, FEED, VitalGrid, bpmTone, readFeed, useNow } from '@/components/vitals'
import { ALERT } from '@/components/alert-meta'
import { cn } from '@/lib/cn'
import { actions, supabase, useAlerts, useMe, useMedications, useReadings, type Patient } from '@/lib/data'
import { bpmStatus } from '@/lib/vitals'

const TIPS = [
  { icon: Droplets, tip: 'Stay hydrated — aim for about 8 glasses of water today.' },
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

/** Posts the patient's position to the chat so the care team can find them. */
function shareLocation(id: string, emergency: boolean) {
  const prefix = emergency ? '🚨📍 EMERGENCY LOCATION: ' : '📍 Patient location: '
  const failed = (why: string) => actions.send(id, 'system', `${prefix}${why} Please contact the patient directly.`)
  if (!navigator.geolocation) return void failed('This browser cannot share location.')
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      const lat = coords.latitude, lng = coords.longitude
      actions.send(id, 'system', `${prefix}${lat.toFixed(6)}, ${lng.toFixed(6)} — https://www.google.com/maps?q=${lat},${lng}`)
      actions.updateMe({ last_location: { lat, lng, updatedAt: Date.now() } })
    },
    () => failed('Location access was not given.'),
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
  )
}

function Panel({ me }: { me: Patient }) {
  const now = useNow()
  const { state, vitals } = readFeed(me, now)
  const [range, setRange] = useState<'1' | '24' | '168'>('1')
  const { data: readings } = useReadings(me.id, Number(range))
  const { data: alerts } = useAlerts(me.id)
  const [camera, setCamera] = useState(false)
  const [sending, setSending] = useState(false)
  const bpm = vitals?.bpm ?? null
  const tone = bpmTone(bpm, me)
  const status = bpm ? { normal: 'Normal', warning: 'Elevated', critical: 'Critical' }[bpmStatus(bpm, me)] : FEED[state].label

  // presence, so the care team can see who has the panel open
  useEffect(() => {
    const beat = () => { if (!document.hidden) supabase().from('profiles').update({ last_active: new Date().toISOString() }).eq('id', me.id).then() }
    beat()
    const t = setInterval(beat, 60_000)
    return () => clearInterval(t)
  }, [me.id])

  const ask = async (kind: 'support_request' | 'emergency_sos') => {
    if (sending) return
    setSending(true)
    const sos = kind === 'emergency_sos'
    const ok = await actions.requestHelp(kind)
    setSending(false)
    if (!ok) { if (sos) toast.error('SOS did not send. Call 112 now.', { duration: 8000 }); return }
    shareLocation(me.id, sos)
    if (sos) setCamera(true)
    toast.success(sos ? 'Emergency SOS sent to your care team' : 'Support requested — your care team has been told', { duration: 5000 })
    go('chat')
  }

  return (
    <div className="relative min-h-screen overflow-x-clip pb-28">
      <div className="pointer-events-none fixed inset-0 -z-10"><PerspectiveGrid className="h-full" gridSize={34} /><div className="aurora absolute inset-0" /></div>

      <header className="sticky top-0 z-30 px-3 pt-3">
        <div className="glass mx-auto flex max-w-7xl items-center gap-3 !rounded-full py-2 pr-3 pl-2">
          <span className="grid size-10 place-items-center overflow-hidden rounded-full bg-[#f4eee2]"><Image src="/logo/mark.png" alt="Guardian Pulse" width={38} height={38} /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display font-bold text-bronze">Guardian Pulse</p>
            <p className="truncate text-xs text-muted">{new Date(now).toLocaleString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p>
          </div>
          <Badge tone={FEED[state].tone} live={state === 'live' || state === 'calculating'}>{state === 'live' ? 'Monitoring' : state === 'off' ? 'Monitoring paused' : FEED[state].label}</Badge>
          <PanelSwitch role={me.role} current="patient" className="hidden sm:grid" />
          <UserButton />
        </div>
        <PanelSwitch role={me.role} current="patient" className="mx-auto mt-2 max-w-7xl !bg-card shadow-sm sm:hidden" />
      </header>

      <main id="top" className="mx-auto max-w-7xl space-y-4 px-3 pt-5">
        <AnimatePresence>
          {(state === 'off' || state === 'nosignal') && (
            <motion.div role="status" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <div className="glass flex flex-wrap items-center gap-3 !border-red/40 p-4">
                <span className="grid size-11 place-items-center rounded-2xl bg-red/15 text-red"><PowerOff className="size-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-red">{state === 'off' ? 'Medical kit not connected' : 'No signal from your medical kit'}</p>
                  <p className="text-xs text-muted">Heart and vital readings are unavailable right now. SOS and support still work.</p>
                </div>
                <LiquidButton size="sm" onClick={() => ask('support_request')}><LifeBuoy className="size-4" />Get support</LiquidButton>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
            <h1 className="text-3xl font-bold sm:text-5xl">Hello, <span className="text-bronze">{me.name.split(' ')[0]}</span></h1>
            <p className="mt-1 text-sm text-muted">{state === 'live' ? 'Your vitals are updating live.' : 'Your health panel is ready.'}</p>
          </motion.div>
          <div className="flex flex-wrap gap-2">
            <LiquidButton disabled={sending} onClick={() => ask('support_request')}><LifeBuoy className="size-4" />Support</LiquidButton>
            <LiquidButton variant="destructive" size="lg" disabled={sending} onClick={() => ask('emergency_sos')} className="!bg-red" textColor="#ffffff" fillColor="#8f2424" activeTextColor="#ffffff"><Siren className="size-5" />Emergency SOS</LiquidButton>
          </div>
        </div>

        <div id="vitals" className="grid scroll-mt-24 gap-4 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
          <Card className="flex flex-col items-center justify-center">
            <Gauge value={bpm} min={40} max={160} unit="beats per minute" caption="Heart rate" tone={tone} />
            <Badge tone={tone} live={!!bpm}>{status}</Badge>
          </Card>
          <VitalGrid vitals={vitals} state={state} />
        </div>

        <div id="ecg" className="grid scroll-mt-24 gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Card>
            <Head title="Live ECG Sweep & Rhythm" sub="Real-time 500 Hz telemetry streamed from BioAmp EXG">
              <Badge tone={FEED[state].tone} live={state === 'live'}>{FEED[state].label}</Badge>
            </Head>
            <LiveSweepECG className="mb-4" />
            <div className="mt-5 mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Heart rate history</h3>
              <Segment label="History range" value={range} onChange={setRange} options={[{ id: '1', label: '1 hour' }, { id: '24', label: '24 hours' }, { id: '168', label: '7 days' }]} />
            </div>
            {readings ? <Trend points={readings.map((r) => ({ at: r.recorded_at, value: r.bpm }))} unit="bpm" label="Heart rate history" /> : <Loading />}
          </Card>
          <Card delay={0.05}><Head title="Health analysis" sub="Current scores" /><Diagnostics vitals={vitals} /></Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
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

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Card className="flex h-[560px] flex-col scroll-mt-24" id="chat">
            <Head title="Care team chat" sub="Messages reach the team instantly" />
            <Chat patientId={me.id} as="patient" className="flex-1" />
          </Card>
          <Contact me={me} onCamera={() => setCamera(true)} />
        </div>
      </main>

      <AnimatePresence>{camera && <CameraBroadcast patientId={me.id} onClose={() => setCamera(false)} />}</AnimatePresence>

      <GlassDock items={[
        { title: 'Emergency SOS', icon: Siren, danger: true, onClick: () => ask('emergency_sos') },
        { title: 'Care team chat', icon: MessageSquare, onClick: () => go('chat') },
        { title: 'Vitals', icon: HeartPulse, onClick: () => go('vitals') },
        { title: 'Heart rhythm', icon: Activity, onClick: () => go('ecg') },
        { title: 'Medication', icon: Pill, onClick: () => go('meds') },
        { title: 'My details', icon: Settings, onClick: () => go('details') },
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
              <LiquidButton variant="ghost" size="icon" className="!size-7 !min-h-7" aria-label="Dismiss tip" onClick={() => setHidden((h) => [...h, t.i])}><X className="size-3.5" /></LiquidButton>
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
  const [emergency, setEmergency] = useState(me.emergency_contact ?? '')
  const [busy, setBusy] = useState(false)
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    await actions.updateMe({ phone: phone.trim(), emergency_contact: emergency.trim() }, 'Details saved')
    setBusy(false)
  }
  return (
    <Card id="details" delay={0.05} className="scroll-mt-24">
      <Head title="My details" sub={me.email ?? undefined} />
      <form onSubmit={save} className="space-y-3">
        <label className="block text-xs font-semibold text-muted">Phone number
          <input className="field mt-1.5" type="tel" autoComplete="tel" maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 …" /></label>
        <label className="block text-xs font-semibold text-muted">Emergency contact
          <input className="field mt-1.5" maxLength={120} value={emergency} onChange={(e) => setEmergency(e.target.value)} placeholder="Name and phone number" /></label>
        <LiquidButton type="submit" variant="solid" disabled={busy} className="w-full"><Save className="size-4" />Save details</LiquidButton>
      </form>
      <div className="mt-5 space-y-2 border-t border-black/10 pt-4">
        <LiquidButton variant="destructive" className="w-full" onClick={onCamera}><Siren className="size-4" />Share emergency camera</LiquidButton>
        <LiquidButton className="w-full" onClick={() => window.location.assign('tel:112')}><Phone className="size-4" />Call 112</LiquidButton>
      </div>
    </Card>
  )
}
