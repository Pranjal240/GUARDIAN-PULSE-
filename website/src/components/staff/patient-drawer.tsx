'use client'

// Full record of one patient: live data, alerts, chat, camera, care plan and settings.
import { motion } from 'framer-motion'
import { MapPin, Phone, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CameraViewer } from '@/components/camera'
import { Chat } from '@/components/chat'
import { EcgTrace } from '@/components/ecg-trace'
import { Gauge, Trend } from '@/components/ui/charts'
import { Loading } from '@/components/ui/ecg-loader'
import { Avatar, Badge, Head, Segment, Switch } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import { Diagnostics, FEED, VitalGrid, bpmTone, readFeed, useNow } from '@/components/vitals'
import {
  actions, useAlerts, useAssignments, useMedications, useNotes, usePeople, useReadings, type Mode, type Patient,
} from '@/lib/data'
import { SUPER_ADMIN_EMAIL, type Role } from '@/lib/roles'
import { AlertRow, MonitorSwitch, ago } from './parts'
import { useStaff } from './shell'

export type DrawerTab = 'live' | 'alerts' | 'chat' | 'care' | 'settings'

export default function PatientDrawer({ id, tab: first, onClose }: { id: string; tab: DrawerTab; onClose: () => void }) {
  const { data: people } = usePeople()
  const patient = people?.find((p) => p.id === id)
  const [tab, setTab] = useState<DrawerTab>(first)
  const now = useNow()

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    const was = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', esc)
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = was }
  }, [onClose])

  return (
    <motion.div className="fixed inset-0 z-[45] flex justify-end" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <button type="button" aria-label="Close patient record" className="absolute inset-0 bg-black/55 backdrop-blur-sm" onClick={onClose} />
      <motion.aside role="dialog" aria-modal="true" aria-label={patient?.name ?? 'Patient record'} initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
        transition={{ type: 'spring', stiffness: 320, damping: 34 }} className="glass relative flex h-full w-full max-w-3xl flex-col !rounded-none sm:!rounded-l-[28px]">
        {!patient ? <Loading className="flex-1" /> : (<>
          <header className="space-y-3 border-b border-black/10 p-4">
            <div className="flex items-center gap-3">
              <Avatar name={patient.name} url={patient.avatar_url} size={52} />
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-xl font-semibold">{patient.name}</h2>
                <p className="truncate text-xs text-muted">{patient.email ?? 'No email'} · seen {ago(patient.last_active, now)}</p>
              </div>
              <MonitorSwitch patient={patient} />
              <LiquidButton variant="ghost" size="icon" aria-label="Close" onClick={onClose}><X className="size-5" /></LiquidButton>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={FEED[readFeed(patient, now).state].tone} live={readFeed(patient, now).state === 'live'}>Monitor {FEED[readFeed(patient, now).state].label}</Badge>
              {patient.needs_support && <Badge tone="red" live>Needs help</Badge>}
              <span className="flex-1" />
              {patient.phone && <LiquidButton size="sm" onClick={() => window.location.assign(`tel:${patient.phone}`)}><Phone className="size-3.5" />Call</LiquidButton>}
              {patient.last_location && <LiquidButton size="sm" onClick={() => window.open(`https://www.google.com/maps?q=${patient.last_location!.lat},${patient.last_location!.lng}`, '_blank', 'noopener')}><MapPin className="size-3.5" />Location · {ago(new Date(patient.last_location.updatedAt).toISOString(), now)}</LiquidButton>}
              {patient.needs_support && <LiquidButton size="sm" variant="accent" onClick={() => actions.endSupport(patient.id)}>End support</LiquidButton>}
            </div>
            <Segment label="Record section" value={tab} onChange={setTab} options={[
              { id: 'live', label: 'Live' }, { id: 'alerts', label: 'Alerts' }, { id: 'chat', label: 'Chat' }, { id: 'care', label: 'Care plan' }, { id: 'settings', label: 'Settings' },
            ]} />
          </header>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 pb-8">
            {patient.camera_active && <CameraViewer patientId={patient.id} name={patient.name} />}
            {tab === 'live' && <Live patient={patient} now={now} />}
            {tab === 'alerts' && <Alerts id={patient.id} />}
            {tab === 'chat' && <ChatTab patient={patient} />}
            {tab === 'care' && <Care id={patient.id} />}
            {tab === 'settings' && <PatientSettings patient={patient} people={people!} />}
          </div>
        </>)}
      </motion.aside>
    </motion.div>
  )
}

function Live({ patient, now }: { patient: Patient; now: number }) {
  const { state, vitals } = readFeed(patient, now)
  const [range, setRange] = useState<'1' | '24' | '168'>('1')
  const { data: readings } = useReadings(patient.id, Number(range))
  const bpm = vitals?.bpm ?? null
  return (<>
    <div className="grid gap-4 sm:grid-cols-[260px_minmax(0,1fr)]">
      <div className="well grid place-items-center p-3"><Gauge value={bpm} min={40} max={160} unit="bpm" caption="Heart rate" tone={bpmTone(bpm, patient)} /></div>
      <div className="flex flex-col justify-center gap-2"><EcgTrace state={state} bpm={bpm} className="h-36" />
        <p className="text-xs text-muted">Mode: <span className="text-ink capitalize">{patient.mode}</span> · Critical below {patient.bpm_low} or above {patient.bpm_high} bpm</p></div>
    </div>
    <VitalGrid vitals={vitals} state={state} />
    <div className="well p-4">
      <Head title="Heart rate history"><Segment label="History range" value={range} onChange={setRange} options={[{ id: '1', label: '1h' }, { id: '24', label: '24h' }, { id: '168', label: '7d' }]} /></Head>
      {readings ? <Trend points={readings.map((r) => ({ at: r.recorded_at, value: r.bpm }))} unit="bpm" label="Heart rate history" /> : <Loading />}
    </div>
    <div className="well p-4"><Head title="Health analysis" /><Diagnostics vitals={vitals} /></div>
  </>)
}

function Alerts({ id }: { id: string }) {
  const { data } = useAlerts(id)
  if (!data) return <Loading />
  if (!data.length) return <p className="well p-4 text-sm text-muted">No alerts for this patient.</p>
  return <div className="space-y-2">{data.map((a, i) => <AlertRow key={a.id} alert={a} index={i} />)}</div>
}

function ChatTab({ patient }: { patient: Patient }) {
  const { me } = useStaff()
  return (<>
    <Chat patientId={patient.id} as="support" className="h-[56vh]" />
    {me.role === 'admin' && (
      <LiquidButton size="sm" variant="destructive" onClick={() => { if (window.confirm(`Permanently delete the whole chat history with ${patient.name}?`)) actions.clearChat(patient.id) }}>
        <Trash2 className="size-3.5" />Clear chat history
      </LiquidButton>
    )}
  </>)
}

function Care({ id }: { id: string }) {
  const { me } = useStaff()
  const { data: notes } = useNotes(id)
  const { data: meds } = useMedications(id)
  const [note, setNote] = useState('')
  const [med, setMed] = useState({ name: '', dosage: '', time_of_day: '' })
  return (<>
    <section className="well p-4">
      <Head title="Medication" sub="The patient sees this list and marks doses taken" />
      <ul className="mb-3 space-y-2">
        {meds?.map((m) => (
          <li key={m.id} className="flex items-center gap-3 rounded-xl bg-black/[0.05] px-3 py-2">
            <span className="min-w-0 flex-1"><b className="block truncate text-sm">{m.name}</b><span className="text-xs text-muted">{[m.time_of_day, m.dosage].filter(Boolean).join(' · ')}{m.last_taken_on ? ` · last taken ${m.last_taken_on}` : ''}</span></span>
            <LiquidButton size="icon" variant="ghost" aria-label={`Remove ${m.name}`} onClick={() => { if (window.confirm(`Remove ${m.name}?`)) actions.removeMedication(m.id) }}><Trash2 className="size-4" /></LiquidButton>
          </li>
        ))}
        {meds?.length === 0 && <li className="text-sm text-muted">No medication listed.</li>}
      </ul>
      <form className="grid gap-2 sm:grid-cols-[1.3fr_1fr_0.8fr_auto]" onSubmit={async (e) => {
        e.preventDefault()
        if (med.name.trim() && await actions.addMedication(id, { ...med, name: med.name.trim() })) setMed({ name: '', dosage: '', time_of_day: '' })
      }}>
        <input className="field" required maxLength={120} placeholder="Medicine" aria-label="Medicine" value={med.name} onChange={(e) => setMed({ ...med, name: e.target.value })} />
        <input className="field" maxLength={200} placeholder="Dose / purpose" aria-label="Dose or purpose" value={med.dosage} onChange={(e) => setMed({ ...med, dosage: e.target.value })} />
        <input className="field" type="time" aria-label="Time of day" value={med.time_of_day} onChange={(e) => setMed({ ...med, time_of_day: e.target.value })} />
        <LiquidButton type="submit" variant="solid" size="sm">Add</LiquidButton>
      </form>
    </section>
    <section className="well p-4">
      <Head title="Clinical notes" sub="Visible to the care team only" />
      <form className="space-y-2" onSubmit={async (e) => { e.preventDefault(); if (note.trim() && await actions.addNote(id, note.trim(), me.name)) setNote('') }}>
        <textarea className="field min-h-24" maxLength={4000} placeholder="Observations, follow-ups…" aria-label="New note" value={note} onChange={(e) => setNote(e.target.value)} />
        <LiquidButton type="submit" variant="solid" size="sm" disabled={!note.trim()}>Save note</LiquidButton>
      </form>
      <ul className="mt-3 space-y-2">
        {notes?.map((n) => (
          <li key={n.id} className="rounded-xl bg-black/[0.05] px-3 py-2">
            <p className="text-sm whitespace-pre-wrap">{n.note}</p>
            <p className="mt-1 flex items-center gap-2 text-[11px] text-muted"><span className="flex-1">{n.author_name ?? 'Care team'} · {ago(n.created_at)}</span>
              {(n.author_id === me.id || me.role === 'admin') && <LiquidButton size="icon" variant="ghost" className="!size-7 !min-h-7" aria-label="Delete note" onClick={() => { if (window.confirm('Delete this note?')) actions.removeNote(n.id) }}><Trash2 className="size-3.5" /></LiquidButton>}</p>
          </li>
        ))}
      </ul>
    </section>
  </>)
}

function PatientSettings({ patient, people }: { patient: Patient; people: Patient[] }) {
  const { me } = useStaff()
  const { data: assigned } = useAssignments()
  const [mode, setMode] = useState<Mode>(patient.mode)
  const [low, setLow] = useState(patient.bpm_low)
  const [high, setHigh] = useState(patient.bpm_high)
  const doctors = people.filter((p) => p.role === 'doctor' || p.role === 'admin')
  const isDoctorHere = (d: string) => !!assigned?.some((a) => a.doctor_id === d && a.patient_id === patient.id)
  const locked = patient.id === me.id || patient.email === SUPER_ADMIN_EMAIL
  return (<>
    <section className="well space-y-4 p-4">
      <Head title="Monitoring" />
      <Segment label="Monitoring mode" value={mode} onChange={setMode} options={[{ id: 'normal', label: 'Normal' }, { id: 'sleep', label: 'Sleep' }, { id: 'parkinson', label: 'Parkinson' }]} />
      <label className="block text-sm">Critical below <b className="font-mono text-bronze">{low} bpm</b>
        <input type="range" min={30} max={70} value={low} onChange={(e) => setLow(Number(e.target.value))} className="mt-2 w-full accent-[#4caf78]" /></label>
      <label className="block text-sm">Critical above <b className="font-mono text-red">{high} bpm</b>
        <input type="range" min={100} max={180} value={high} onChange={(e) => setHigh(Number(e.target.value))} className="mt-2 w-full accent-[#e05252]" /></label>
      <LiquidButton variant="solid" size="sm" onClick={() => actions.saveSettings(patient.id, mode, low, high)}>Save settings</LiquidButton>
    </section>
    <section className="well p-4 text-sm"><Head title="Contacts" />
      <p><span className="text-muted">Phone:</span> {patient.phone || 'Not added'}</p>
      <p className="mt-1"><span className="text-muted">Emergency contact:</span> {patient.emergency_contact || '112'}</p>
    </section>
    {me.role === 'admin' && (<>
      <section className="well p-4">
        <Head title="Assigned doctors" sub="Assigned doctors can see and care for this patient" />
        {doctors.length === 0 ? <p className="text-sm text-muted">No doctor accounts yet. Give someone doctor access on the Access page.</p> : (
          <ul className="space-y-2">{doctors.map((d) => (
            <li key={d.id} className="flex items-center gap-3"><span className="flex-1 truncate text-sm">{d.name}</span>
              <Switch on={isDoctorHere(d.id)} label={`Assign ${d.name}`} onChange={(on) => actions.assignDoctor(d.id, patient.id, on)} /></li>
          ))}</ul>
        )}
      </section>
      <section className="well p-4">
        <Head title="Panel access" sub={locked ? 'This account’s access cannot be changed here' : 'Which panel this account can open'} />
        {!locked && <Segment<Role> label="Panel access" value={patient.role} options={[{ id: 'patient', label: 'Patient' }, { id: 'doctor', label: 'Doctor' }, { id: 'admin', label: 'Admin' }]}
          onChange={(r) => { if (r !== patient.role && window.confirm(`Give ${patient.name} ${r} access?`)) actions.setRole(patient.id, r) }} />}
      </section>
    </>)}
  </>)
}
