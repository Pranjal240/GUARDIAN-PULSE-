'use client'

// Overview of the admin and doctor panels: the Fernly grid, filled with live patient data.
import { useRouter } from 'next/navigation'
import { AnimatePresence } from 'framer-motion'
import { CheckCircle2, ChevronRight, HeartPulse, Phone, Search, ShieldCheck, Siren, Users } from 'lucide-react'
import ActivityFeed from '@/components/activity'
import { TriageBoard } from '@/components/ai/triage'
import { ALERT } from '@/components/alert-meta'
import { EcgTrace } from '@/components/ecg-trace'
import { AlertRow, ago } from '@/components/staff/parts'
import { useStaff } from '@/components/staff/shell'
import { Bars, HalfDial } from '@/components/ui/charts'
import { Loading } from '@/components/ui/ecg-loader'
import { Avatar, Card, Empty, Head, Kpi, PageHead, Problem } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import { FEED, bpmTone, readFeed, useNow } from '@/components/vitals'
import { RollingNumber } from '@/components/ui/rolling-number'
import { cn } from '@/lib/cn'
import { actions, useAlerts, usePatients, useRequests } from '@/lib/data'
import { byOrder, isActiveNow } from '@/lib/order'
import { countByDay, focusIds, isCurrent } from '@/lib/vitals'

const PILL = { green: 'bg-green/12 text-green', beige: 'bg-[#efdcb2] text-bronze', red: 'bg-red/12 text-red', dim: 'bg-black/[0.06] text-muted', ink: 'bg-night text-card' }

export default function Overview() {
  const { me, base, openPatient, openSearch } = useStaff()
  const admin = base === '/dashboard'
  const router = useRouter()
  const now = useNow()
  const { data: patients, error } = usePatients()
  const { data: alerts } = useAlerts()
  const { data: requests } = useRequests()

  // only people signed in within the last three hours (and any open SOS) are shown as needing attention
  const watched = focusIds(patients ?? [], alerts ?? [], now)
  const active = alerts?.filter((a) => a.status === 'active' && watched.has(a.patient_id)) ?? []
  const resolved = alerts?.filter((a) => a.status === 'resolved' && watched.has(a.patient_id)) ?? []
  const resolvedToday = alerts?.filter((a) => a.resolved_at && new Date(a.resolved_at).toDateString() === new Date(now).toDateString()).length
  const feeds = patients?.map((p) => ({ p, ...readFeed(p, now) })) ?? []
  const live = feeds.filter((f) => f.state === 'live')
  const off = feeds.filter((f) => f.state === 'off').length
  const avg = live.length ? Math.round(live.reduce((s, f) => s + (f.vitals?.bpm ?? 0), 0) / live.length) : null
  const pending = admin ? (requests?.filter((r) => r.status === 'pending').length ?? 0) : 0
  const hour = new Date(now).getHours()
  // red alerts first, and within a colour the one that has waited longest
  const urgent = [...active].sort((a, b) => Number(ALERT[b.type]?.tone === 'red') - Number(ALERT[a.type]?.tone === 'red') || Date.parse(a.created_at) - Date.parse(b.created_at))[0]
  const urgentMeta = urgent ? ALERT[urgent.type] ?? ALERT.general : null
  // live monitors first, critical readings at the very top
  const rank = (f: (typeof feeds)[number]) => (f.state === 'live' ? (bpmTone(f.vitals?.bpm, f.p) === 'red' ? 0 : 1) : f.p.needs_support ? 2 : 3)
  // people using the app now come first
  const people = feeds.filter((f) => watched.has(f.p.id)).sort(byOrder('active', now, (f) => f.p, rank))
  const watch = [...people].sort((a, b) => rank(a) - rank(b))[0]
  const week = countByDay(alerts ?? [], 7, new Date(now))
  const queue = [...active, ...resolved].slice(0, 5)

  return (<>
    <PageHead title={`Good ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'},`} accent={me.name.split(' ')[0]}
      sub={active.length ? `${active.length} alert${active.length > 1 ? 's' : ''} need attention.` : 'No open alerts. Everyone is looked after.'}>
      <LiquidButton variant="solid" onClick={() => openSearch()}><Search className="size-4" />Find a patient</LiquidButton>
      {admin && !!pending
        ? <LiquidButton onClick={() => router.push('/dashboard/admin-requests')}><ShieldCheck className="size-4" />{pending} access request{pending > 1 ? 's' : ''}</LiquidButton>
        : <LiquidButton onClick={() => router.push(`${base}/alerts`)}><Siren className="size-4" />Alert history</LiquidButton>}
    </PageHead>
    {error && <Problem message={error} />}
    {patients && alerts && <TriageBoard patients={patients} alerts={alerts} now={now} onOpen={openPatient} />}

    <div className="dash">
      <div className="grid [grid-area:s1]"><Kpi icon={Users} tone="green" label={admin ? 'Patients' : 'My patients'} value={patients?.length} foot={`${patients?.filter((p) => isCurrent(p, now)).length ?? 0} active in 3 h`} onClick={() => router.push(`${base}/patients`)} /></div>
      <div className="grid [grid-area:s2]"><Kpi icon={Siren} tone={active.length ? 'red' : 'beige'} delay={0.05} label="Active alerts" value={alerts && active.length} foot={active.length ? 'Needs attention' : 'All clear'} onClick={() => router.push(`${base}/alerts`)} /></div>
      <div className="grid [grid-area:s3]"><Kpi icon={HeartPulse} tone="ink" delay={0.1} still label="Average heart rate" value={avg} suffix="bpm" foot={`${live.length} monitor${live.length === 1 ? '' : 's'} live`} onClick={() => router.push(`${base}/ecg`)} /></div>
      <div className="grid [grid-area:s4]"><Kpi icon={CheckCircle2} delay={0.15} label="Resolved today" value={resolvedToday} foot="Alerts marked safe" /></div>

      <Card delay={0.1} className="[grid-area:an]">
        <Head title="Alerts this week" sub="Hatched days had none" />
        {!alerts ? <Loading /> : <Bars data={week} unit="alerts" label="Alerts raised on each of the last seven days" height={170} tone={(_, i) => (i === week.length - 1 ? 'red' : i % 2 ? 'green' : 'ink')} />}
      </Card>

      <Card delay={0.15} className="flex flex-col [grid-area:nx]">
        <Head title="Next urgent" />
        {urgent && urgentMeta ? (<>
          <p className={cn('flex items-center gap-2 text-xs font-bold tracking-widest uppercase', urgentMeta.tone === 'red' ? 'text-red' : 'text-bronze')}><urgentMeta.icon className="size-4" />{urgentMeta.label}</p>
          <p className="mt-2 font-display text-[26px] leading-tight font-bold break-words">{urgent.patient?.name ?? 'Unknown patient'}</p>
          <p className="mt-1 mb-5 text-sm text-muted">Waiting since {ago(urgent.created_at, now)}</p>
          <div className="mt-auto grid gap-2">
            <LiquidButton variant="solid" onClick={() => openPatient(urgent.patient_id, urgent.type === 'support_request' ? 'chat' : 'live')}>Open record<ChevronRight className="size-4" /></LiquidButton>
            <div className="flex gap-2">
              <LiquidButton size="sm" variant="accent" className="flex-1" onClick={() => actions.resolveAlert(urgent.id)}>Mark safe</LiquidButton>
              {urgent.patient?.phone && <LiquidButton size="sm" className="flex-1" onClick={() => window.location.assign(`tel:${urgent.patient!.phone}`)}><Phone className="size-4" />Call</LiquidButton>}
            </div>
          </div>
        </>) : !alerts ? <Loading /> : <Empty icon={CheckCircle2} title="Nothing urgent" text="New emergencies appear here first." />}
      </Card>

      <div className="flex min-w-0 flex-col gap-4 [grid-area:sd]">
        <Card delay={0.1} className="flex-1">
          <Head title={admin ? 'Patients' : 'My patients'} sub="Signed in within 3 hours"><LiquidButton size="sm" onClick={() => openSearch()}><Search className="size-3.5" />Find</LiquidButton></Head>
          {!patients ? <Loading /> : people.length === 0 ? <Empty icon={Users} title={patients.length ? 'Nobody active' : 'No patients yet'} text={patients.length ? 'No one has signed in during the last 3 hours.' : admin ? undefined : 'An administrator assigns patients to you.'} /> : (
            <ul className="space-y-1">
              {people.slice(0, 6).map(({ p, state, vitals }) => (
                <li key={p.id}>
                  <button type="button" onClick={() => openPatient(p.id)} className="flex w-full cursor-pointer items-center gap-3 rounded-2xl p-1.5 text-left transition-colors hover:bg-sand/40">
                    <Avatar name={p.name} url={p.avatar_url} size={38} />
                    <span className="min-w-0 flex-1"><b className="block truncate text-sm">{p.name}</b><span className="block truncate text-xs text-muted">{p.needs_support ? 'Asking for support' : isActiveNow(p, now) ? 'Active now' : `Seen ${ago(p.last_active, now)}`}</span></span>
                    <span className={cn('rounded-lg px-2 py-1 font-mono text-xs font-bold whitespace-nowrap', PILL[vitals ? bpmTone(vitals.bpm, p) : FEED[state].tone])}>{vitals?.bpm != null ? <RollingNumber value={vitals.bpm} className="!text-current" /> : FEED[state].label}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <section className="swirl rounded-[24px] p-4 sm:p-5">
          <p className="text-[19px] font-semibold">Live monitor</p>
          <p className="truncate text-xs text-beige">{watch?.state === 'live' ? watch.p.name : 'No monitor is live right now'}</p>
          <p className="mt-3 font-display text-[44px] leading-none font-bold"><RollingNumber value={watch?.vitals?.bpm ?? null} fallback="Off" className="!text-current" /><span className="ml-1.5 font-sans text-sm font-semibold text-beige">bpm</span></p>
          <EcgTrace dark state={watch?.state ?? 'off'} bpm={watch?.vitals?.bpm} vitals={watch?.vitals} measured={watch?.vitals?.source === 'device' ? watch.p.id : undefined} standby={!watch?.p.ecg_stream_enabled} standbyLabel="Waiting for clinician trigger" className="mt-3 !h-20" />
          <div className="mt-3 flex gap-2">
            {watch && watch.vitals?.source !== 'device' && (
              <LiquidButton variant={watch.p.ecg_stream_enabled ? 'accent' : 'solid'} size="sm" className="flex-1"
                onClick={() => actions.setEcgStream(watch.p.id, !watch.p.ecg_stream_enabled, watch.p.name)}>
                {watch.p.ecg_stream_enabled ? 'Stop ECG' : 'Trigger ECG'}
              </LiquidButton>
            )}
            <LiquidButton variant="beige" size="sm" className="flex-1" disabled={!watch} onClick={() => watch && openPatient(watch.p.id)}>Open record</LiquidButton>
          </div>
        </section>
      </div>

      <Card delay={0.2} className="[grid-area:cq]">
        <Head title="Care queue" sub="Open alerts first"><LiquidButton size="sm" onClick={() => router.push(`${base}/alerts`)}>View all</LiquidButton></Head>
        {!alerts ? <Loading /> : queue.length === 0 ? <Empty icon={CheckCircle2} title="All clear" text="New alerts appear here the moment they are raised." /> : (
          <div className="space-y-2"><AnimatePresence initial={false}>{queue.map((a, i) => <AlertRow key={a.id} alert={a} index={i} />)}</AnimatePresence></div>
        )}
      </Card>

      <ActivityFeed className="[grid-area:af]" />

      <Card delay={0.25} className="flex flex-col [grid-area:mc]">
        <Head title="Monitoring coverage" sub={`${patients?.length ?? 0} patients`} />
        {!patients ? <Loading /> : (
          <HalfDial caption="live now" parts={[
            { label: 'Live', value: live.length, tone: 'green' },
            { label: 'Waiting', value: feeds.length - live.length - off, tone: 'beige' },
            { label: 'Off', value: off, tone: 'hatch' },
          ]} />
        )}
        {admin ? (
          <div className="mt-auto flex flex-wrap gap-2 pt-5">
            <LiquidButton variant="accent" size="sm" className="flex-1" disabled={!patients?.length} onClick={() => { if (window.confirm('Turn monitoring ON for every patient?')) actions.setAllMonitors(true) }}>Turn all on</LiquidButton>
            <LiquidButton variant="destructive" size="sm" className="flex-1" disabled={off === feeds.length} onClick={() => { if (window.confirm('Turn monitoring OFF for every patient?')) actions.setAllMonitors(false) }}>Turn all off</LiquidButton>
          </div>
        ) : <LiquidButton size="sm" className="mt-auto" onClick={() => router.push('/doctor/patients')}>See my patients</LiquidButton>}
      </Card>
    </div>
  </>)
}
