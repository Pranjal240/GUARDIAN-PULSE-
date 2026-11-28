'use client'

// Early warnings for the care team: who to look at first and why, and where one heart rate is heading.
// Only people signed in within the last three hours are listed, plus anyone whose SOS is still open.
import { AnimatePresence, motion } from 'framer-motion'
import { Activity, Check, CheckCheck, ChevronRight, MessagesSquare, ShieldCheck, TrendingDown, TrendingUp } from 'lucide-react'
import { openAssistant } from '@/components/ai/launcher'
import { Avatar, Badge, Card, Empty, Head } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import { readFeed } from '@/components/vitals'
import { cn } from '@/lib/cn'
import { actions, useAlerts, useReadings, type Alert, type Patient } from '@/lib/data'
import { assess, forecast, type Level } from '@/lib/triage'
import { focusIds } from '@/lib/vitals'

const LOOK: Record<Level, { label: string; tone: 'red' | 'beige' | 'green' | 'dim'; ring: string }> = {
  critical: { label: 'Critical', tone: 'red', ring: '#bf2e28' }, high: { label: 'High', tone: 'red', ring: '#d4473f' },
  watch: { label: 'Watch', tone: 'beige', ring: '#a9822f' }, stable: { label: 'Stable', tone: 'green', ring: '#17613c' }, unknown: { label: 'No data', tone: 'dim', ring: '#8a7c69' },
}

const triageOf = (p: Patient, alerts: Alert[], now: number) =>
  assess({ vitals: readFeed(p, now).vitals, low: p.bpm_low, high: p.bpm_high, alerts: alerts.filter((a) => a.patient_id === p.id), needsSupport: p.needs_support, cameraOn: p.camera_active })

/** Closes everything open for one person: their alerts and any support request. */
const markPersonSafe = (p: Patient, open: Alert[]) =>
  actions.markSafe(open.filter((a) => a.patient_id === p.id).map((a) => a.id), p.needs_support ? [p.id] : [])

function Score({ value, level }: { value: number; level: Level }) {
  return (
    <span className="grid size-12 shrink-0 place-items-center rounded-full p-[4px]" style={{ background: `conic-gradient(${LOOK[level].ring} ${value}%, rgba(23,18,13,0.1) 0)` }}>
      <span className="grid size-full place-items-center rounded-full bg-card font-mono text-sm font-bold">{value}</span>
    </span>
  )
}

export function TriageBoard({ patients, alerts, now, onOpen }: { patients: Patient[]; alerts: Alert[]; now: number; onOpen: (id: string) => void }) {
  const watched = focusIds(patients, alerts, now)
  const all = patients.filter((p) => watched.has(p.id)).map((p) => ({ p, ...triageOf(p, alerts, now) }))
  const urgent = all.filter((x) => x.level === 'critical' || x.level === 'high' || x.level === 'watch').sort((a, b) => b.score - a.score)
  const count = (l: Level) => all.filter((x) => x.level === l).length
  const open = alerts.filter((a) => a.status === 'active')
  const asking = patients.filter((p) => p.needs_support)
  const older = open.filter((a) => !watched.has(a.patient_id)).length + asking.filter((p) => !watched.has(p.id)).length

  const clearAll = () => {
    const sos = open.filter((a) => a.type === 'emergency_sos').length
    if (window.confirm(`Mark all safe? This closes ${open.length} open alert(s) and ${asking.length} support request(s) for everyone${sos ? `, including ${sos} SOS emergencies` : ''}.`)) {
      actions.markSafe(open.map((a) => a.id), asking.map((p) => p.id))
    }
  }

  return (
    <Card>
      <Head title="Who needs attention" sub={`${all.length} signed in within the last 3 hours`}>
        <span className="flex flex-wrap items-center gap-1.5">
          {(['critical', 'high', 'watch', 'stable'] as const).map((l) => <Badge key={l} tone={count(l) ? LOOK[l].tone : 'dim'}>{count(l)} {LOOK[l].label}</Badge>)}
        </span>
        <span className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
          <LiquidButton size="sm" variant="accent" disabled={!open.length && !asking.length} onClick={clearAll}><CheckCheck className="size-3.5" />Mark all safe</LiquidButton>
          <LiquidButton size="sm" variant="solid" onClick={() => openAssistant('Who needs attention right now, why, and what should I check first?')}><MessagesSquare className="size-3.5" />Ask Guardian</LiquidButton>
        </span>
      </Head>
      {!urgent.length ? <Empty icon={ShieldCheck} title="Everyone here is safe" text="Nobody signed in during the last 3 hours needs a look right now." /> : (
        <ul className="grid gap-2 lg:grid-cols-2">
          <AnimatePresence initial={false}>
            {urgent.slice(0, 8).map(({ p, score, level, reasons }) => {
              const records = p.needs_support || open.some((a) => a.patient_id === p.id)
              return (
                <motion.li key={p.id} layout="position" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ duration: 0.22 }}
                  className={cn('well flex items-center gap-1 p-1.5 transition-colors hover:!border-green/50', level === 'critical' && '!border-red/50 bg-red/[0.07]')}>
                  <button type="button" onClick={() => onOpen(p.id)} className="pressable flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-2xl p-1.5 text-left">
                    <Score value={score} level={level} />
                    <span className="hidden shrink-0 sm:block"><Avatar name={p.name} url={p.avatar_url} size={36} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2"><b className="truncate text-sm">{p.name}</b><Badge tone={LOOK[level].tone}>{LOOK[level].label}</Badge></span>
                      <span className="line-clamp-2 text-xs text-muted">{reasons.join(' · ')}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted max-sm:hidden" />
                  </button>
                  {records && (
                    <LiquidButton size="icon" variant="accent" aria-label={`Mark ${p.name} safe`} title="Mark safe" onClick={() => markPersonSafe(p, open)}><Check className="size-4" /></LiquidButton>
                  )}
                </motion.li>
              )
            })}
          </AnimatePresence>
        </ul>
      )}
      <p className="mt-3 text-[11px] text-muted">
        {older > 0 && <b className="mr-1">{older} older open record{older > 1 ? 's' : ''} from people not signed in recently; “Mark all safe” closes them too.</b>}
        Scores follow NEWS2 bands and each patient’s limits. A prompt to look, not a diagnosis.
      </p>
    </Card>
  )
}

/** One patient: the risk, why, and the heart rate trend of the last quarter hour. */
export function Outlook({ patient, now }: { patient: Patient; now: number }) {
  const { data: alerts } = useAlerts(patient.id)
  const { data: readings } = useReadings(patient.id, 1)
  const t = triageOf(patient, alerts ?? [], now)
  const open = (alerts ?? []).filter((a) => a.status === 'active')
  const ahead = readFeed(patient, now).state === 'live' && readings ? forecast(readings, patient.bpm_low, patient.bpm_high, now) : null
  const Trend = ahead?.trend === 'rising' ? TrendingUp : ahead?.trend === 'falling' ? TrendingDown : Activity
  return (
    <section aria-label="Early warning" className={cn('well p-3.5', t.level === 'critical' && '!border-red/50 bg-red/[0.07]')}>
      <div className="flex items-center gap-3">
        <Score value={t.score} level={t.level} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm font-bold">Early warning <Badge tone={LOOK[t.level].tone}>{LOOK[t.level].label}</Badge></p>
          <p className="text-xs text-muted">{t.reasons.join(' · ') || (t.level === 'unknown' ? 'No live readings to judge from.' : 'Readings are inside the usual bands.')}</p>
        </div>
      </div>
      {ahead && <p className={cn('mt-2.5 flex items-start gap-2 text-[13px] font-semibold', ahead.minutesToLimit != null && 'text-blood')}><Trend className="mt-0.5 size-4 shrink-0" />{ahead.text}</p>}
      <div className="mt-3 flex gap-2 [&>*]:flex-1">
        {(patient.needs_support || open.length > 0) && <LiquidButton size="sm" variant="accent" onClick={() => markPersonSafe(patient, open)}><Check className="size-3.5" />Mark safe</LiquidButton>}
        <LiquidButton size="sm" onClick={() => openAssistant(`How is ${patient.name} doing, and what should I check next?`)}><MessagesSquare className="size-3.5" />Ask Guardian</LiquidButton>
      </div>
    </section>
  )
}
