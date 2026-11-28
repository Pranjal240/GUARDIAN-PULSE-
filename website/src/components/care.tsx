'use client'

// The people and equipment around a patient: care team, emergency contacts, medical kit, and invitations.
import { motion, AnimatePresence } from 'framer-motion'
import { Check, Copy, Cpu, Phone, Send, Stethoscope, Trash2, UserPlus, X } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import toast from 'react-hot-toast'
import { Loading } from '@/components/ui/ecg-loader'
import { Avatar, Badge, Head, Problem } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import { actions, useCareTeam, useContacts, useDevices, useInvites, useMyInvites } from '@/lib/data'

const copy = (text: string, what: string) =>
  navigator.clipboard.writeText(text).then(() => toast.success(`${what} copied`), () => toast.error('Could not copy. Select the text and copy it by hand.'))

/** A form that clears itself only when the change was saved. */
function useSaving(save: () => Promise<boolean>, reset: () => void) {
  const [busy, setBusy] = useState(false)
  return {
    busy,
    onSubmit: async (e: FormEvent) => {
      e.preventDefault()
      setBusy(true)
      if (await save()) reset()
      setBusy(false)
    },
  }
}

function Row({ children }: { children: ReactNode }) {
  return <motion.li layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 30 }} className="well flex flex-wrap items-center gap-3 p-3">{children}</motion.li>
}

/** For the patient: pick a doctor by email, answer invitations. */
export function CareTeam() {
  const { data: team, error } = useCareTeam()
  const { data: invites } = useMyInvites()
  const [email, setEmail] = useState('')
  const form = useSaving(() => actions.chooseDoctor(email.trim()), () => setEmail(''))
  return (<>
    <Head title="My care team" sub="Doctors listed here can see your live readings" />
    {error && <Problem message={error} />}
    <ul className="space-y-2">
      <AnimatePresence initial={false}>
        {invites?.map((i) => (
          <Row key={`invite-${i.id}`}>
            <span className="min-w-[160px] flex-1 text-sm"><Badge tone="beige" live>Invitation</Badge><b className="mt-1 block">{i.doctor_name}</b><span className="block truncate text-xs text-muted">{i.doctor_email} wants to follow your readings</span></span>
            <LiquidButton size="sm" variant="solid" onClick={() => actions.answerInvite(i.id, true)}><Check className="size-3.5" />Accept</LiquidButton>
            <LiquidButton size="sm" variant="destructive" onClick={() => actions.answerInvite(i.id, false)}>Decline</LiquidButton>
          </Row>
        ))}
        {team?.map((d) => (
          <Row key={d.doctor_id}>
            <Avatar name={d.name} url={d.avatar_url} />
            <span className="min-w-0 flex-1"><b className="block truncate text-sm">{d.name}</b><span className="block truncate text-xs text-muted">{d.email}</span></span>
            <LiquidButton size="icon" variant="ghost" aria-label={`Remove ${d.name}`} onClick={() => { if (window.confirm(`Stop sharing your readings with ${d.name}?`)) actions.removeDoctor(d.doctor_id) }}><X className="size-4" /></LiquidButton>
          </Row>
        ))}
      </AnimatePresence>
    </ul>
    {!team ? <Loading /> : !team.length && !invites?.length && <p className="well p-3 text-sm text-muted">No doctor yet. Enter your doctor’s email below.</p>}
    <form onSubmit={form.onSubmit} className="mt-3 flex flex-wrap gap-2">
      <input className="field min-w-[180px] flex-1" type="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="doctor@hospital.com" aria-label="Doctor’s email" />
      <LiquidButton type="submit" variant="solid" size="sm" disabled={form.busy}><Stethoscope className="size-4" />Add doctor</LiquidButton>
    </form>
  </>)
}

/** People to call and text when an emergency is raised. */
export function Contacts({ patientId, editable }: { patientId: string; editable: boolean }) {
  const { data: contacts, error } = useContacts(patientId)
  const empty = { name: '', relation: '', phone: '' }
  const [c, setC] = useState(empty)
  const form = useSaving(() => actions.addContact(patientId, { name: c.name.trim(), relation: c.relation.trim(), phone: c.phone.trim(), priority: (contacts?.length ?? 0) + 1 }), () => setC(empty))
  return (<>
    <Head title="Emergency contacts" sub="Called and texted, in this order, when an emergency is raised" />
    {error && <Problem message={error} />}
    {!contacts ? <Loading /> : (
      <ol className="space-y-2">
        <AnimatePresence initial={false}>
          {contacts.map((x, i) => (
            <Row key={x.id}>
              <span className="red-card grid size-9 shrink-0 place-items-center rounded-full font-mono text-sm font-bold">{i + 1}</span>
              <span className="min-w-0 flex-1"><b className="block truncate text-sm">{x.name}{x.relation && <span className="font-normal text-muted"> · {x.relation}</span>}</b><span className="font-mono text-xs">{x.phone}</span></span>
              <LiquidButton size="icon" variant="ghost" aria-label={`Call ${x.name}`} onClick={() => window.location.assign(`tel:${x.phone}`)}><Phone className="size-4" /></LiquidButton>
              {editable && <LiquidButton size="icon" variant="ghost" aria-label={`Remove ${x.name}`} onClick={() => { if (window.confirm(`Remove ${x.name}?`)) actions.removeContact(x.id) }}><Trash2 className="size-4" /></LiquidButton>}
            </Row>
          ))}
        </AnimatePresence>
        {!contacts.length && <li className="well p-3 text-sm text-muted">No contacts yet{editable ? '. Add someone who should be called.' : '.'}</li>}
      </ol>
    )}
    {editable && (contacts?.length ?? 0) < 5 && (
      <form onSubmit={form.onSubmit} className="mt-3 grid gap-2 sm:grid-cols-2">
        <input className="field" required maxLength={80} value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} placeholder="Name" aria-label="Contact name" />
        <input className="field" maxLength={40} value={c.relation} onChange={(e) => setC({ ...c, relation: e.target.value })} placeholder="Relation" aria-label="Relation" />
        <input className="field" type="tel" required pattern="\+?[0-9][0-9 \(\)\-]{5,18}[0-9]" title="A phone number, ideally with country code, e.g. +91 98765 43210" value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} placeholder="+91 98765 43210" aria-label="Phone number" />
        <LiquidButton type="submit" variant="solid" size="sm" disabled={form.busy}><UserPlus className="size-4" />Add contact</LiquidButton>
      </form>
    )}
  </>)
}

/** Connects hardware: makes a key, shows how to send readings with it. */
export function Devices({ patientId, editable }: { patientId: string; editable: boolean }) {
  const { data: devices, error } = useDevices(patientId)
  const [name, setName] = useState('')
  const [key, setKey] = useState<string | null>(null)
  const form = useSaving(async () => { const made = await actions.createDevice(patientId, name.trim()); setKey(made); return !!made }, () => setName(''))
  const url = typeof window === 'undefined' ? '' : `${window.location.origin}/api/device/ingest`
  const sample = `curl -X POST ${url} \\\n  -H "Authorization: Bearer ${key ?? '<your key>'}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"bpm":72,"spo2":98,"location":{"lat":28.61,"lng":77.20}}'`
  return (<>
    <Head title="Medical kit" sub="Connect hardware so it can send your readings and raise alarms" />
    {error && <Problem message={error} />}
    {!devices ? <Loading /> : (
      <ul className="space-y-2">
        {devices.map((d) => (
          <li key={d.id} className="well flex items-center gap-3 p-3">
            <Cpu className="size-5 shrink-0 text-green" />
            <span className="min-w-0 flex-1"><b className="block truncate text-sm">{d.name}</b><span className="text-xs text-muted">{d.last_seen_at ? `Last data ${new Date(d.last_seen_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : 'No data received yet'}</span></span>
            <Badge tone={d.last_seen_at && Date.now() - Date.parse(d.last_seen_at) < 60_000 ? 'green' : 'dim'}>{d.last_seen_at && Date.now() - Date.parse(d.last_seen_at) < 60_000 ? 'Sending' : 'Waiting'}</Badge>
            {editable && <LiquidButton size="icon" variant="ghost" aria-label={`Remove ${d.name}`} onClick={() => { if (window.confirm(`Remove ${d.name}? Its key stops working at once.`)) actions.revokeDevice(d.id) }}><Trash2 className="size-4" /></LiquidButton>}
          </li>
        ))}
        {!devices.length && <li className="well p-3 text-sm text-muted">No kit connected.</li>}
      </ul>
    )}
    {key && (
      <div role="status" className="mt-3 rounded-2xl bg-night p-3 text-card">
        <p className="text-xs font-bold text-mint">Copy this key now. It is not shown again.</p>
        <p className="mt-1.5 font-mono text-xs break-all">{key}</p>
        <LiquidButton size="sm" variant="beige" className="mt-2" onClick={() => copy(key, 'Key')}><Copy className="size-3.5" />Copy key</LiquidButton>
      </div>
    )}
    {editable && (
      <form onSubmit={form.onSubmit} className="mt-3 flex flex-wrap gap-2">
        <input className="field min-w-[180px] flex-1" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name this kit, e.g. Wrist band" aria-label="Kit name" />
        <LiquidButton type="submit" variant="solid" size="sm" disabled={form.busy}><Cpu className="size-4" />Create key</LiquidButton>
      </form>
    )}
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer font-semibold">How the kit sends data</summary>
      <pre className="mt-2 overflow-x-auto rounded-xl bg-night p-3 text-[11px] leading-relaxed text-beige">{sample}</pre>
      <p className="mt-2 text-xs text-muted">Optional fields: hrv, stress, body_temp, resp_rate, bp_sys, bp_dia, voltage, tremor_score, seizure_risk, and <b>alarm</b> (&quot;sos&quot;, &quot;cardiac&quot;, &quot;seizure&quot; or &quot;panic&quot;). Readings are stored while monitoring is switched on; an SOS is always accepted.</p>
      <LiquidButton size="sm" className="mt-2" onClick={() => copy(sample, 'Example')}><Copy className="size-3.5" />Copy example</LiquidButton>
    </details>
  </>)
}

/** For doctors: invite patients and follow the answers. */
export function InvitePatients() {
  const { data: invites, error } = useInvites()
  const [email, setEmail] = useState('')
  const form = useSaving(() => actions.invitePatient(email.trim()), () => setEmail(''))
  const link = typeof window === 'undefined' ? '' : `${window.location.origin}/sign-in`
  return (<>
    <Head title="Invite a patient" sub="They appear in your list as soon as they accept">
      <LiquidButton size="sm" onClick={() => copy(`Please join me on Guardian Pulse: sign in as a patient at ${link} with this email address, then accept my invitation under “My care team”.`, 'Invitation message')}><Copy className="size-3.5" />Copy invite message</LiquidButton>
    </Head>
    {error && <Problem message={error} />}
    <form onSubmit={form.onSubmit} className="flex flex-wrap gap-2">
      <input className="field min-w-[200px] flex-1" type="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="patient@email.com" aria-label="Patient’s email" />
      <LiquidButton type="submit" variant="solid" size="sm" disabled={form.busy}><Send className="size-4" />Invite</LiquidButton>
    </form>
    {!!invites?.length && (
      <ul className="mt-3 max-h-56 space-y-2 overflow-y-auto">
        {invites.slice(0, 20).map((i) => (
          <li key={i.id} className="well flex items-center gap-3 p-2.5">
            <span className="min-w-0 flex-1 truncate text-sm">{i.patient_email}</span>
            <Badge tone={i.status === 'accepted' ? 'green' : i.status === 'pending' ? 'beige' : 'dim'} live={i.status === 'pending'}>{i.status === 'pending' ? 'Waiting' : i.status}</Badge>
            {i.status === 'pending' && <LiquidButton size="icon" variant="ghost" aria-label={`Withdraw invitation to ${i.patient_email}`} onClick={() => actions.cancelInvite(i.id)}><X className="size-4" /></LiquidButton>}
          </li>
        ))}
      </ul>
    )}
  </>)
}
