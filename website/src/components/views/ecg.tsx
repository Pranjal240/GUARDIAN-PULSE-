'use client'

import { motion } from 'framer-motion'
import { Activity } from 'lucide-react'
import { useState } from 'react'
import { EcgTrace } from '@/components/ecg-trace'
import { LiveSweepECG } from '@/components/live-sweep-ecg'
import { MonitorSwitch, SearchField, Seen, SortSelect } from '@/components/staff/parts'
import { useStaff } from '@/components/staff/shell'
import { Loading } from '@/components/ui/ecg-loader'
import { Avatar, Badge, Empty, Problem, Segment, TONE_TEXT } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import { FEED, bpmTone, readFeed, useNow } from '@/components/vitals'
import { RollingNumber } from '@/components/ui/rolling-number'
import { cn } from '@/lib/cn'
import { usePatients } from '@/lib/data'
import { byOrder, type Order } from '@/lib/order'
import { bpmStatus, isCurrent } from '@/lib/vitals'

type Filter = 'all' | 'active' | 'live' | 'critical' | 'warning' | 'normal'

export default function HeartMonitor() {
  const { openPatient, openSearch } = useStaff()
  const { data: patients, error } = usePatients()
  const [filter, setFilter] = useState<Filter>('active')
  const [order, setOrder] = useState<Order>('active')
  const now = useNow()
  const cards = (patients ?? []).map((p) => {
    const feed = readFeed(p, now)
    return { p, ...feed, status: feed.vitals?.bpm ? bpmStatus(feed.vitals.bpm, p) : null }
  })
  const passes = (c: (typeof cards)[number], f: Filter) => f === 'all' || (f === 'active' ? c.state !== 'off' || isCurrent(c.p, now) : f === 'live' ? c.state === 'live' : c.status === f)
  const rank = { critical: 0, warning: 1, normal: 2 }
  // within "active first", the most urgent reading leads its group
  const shown = cards.filter((c) => passes(c, filter)).sort(byOrder<(typeof cards)[number]>(order, now, (c) => c.p, (c) => (c.status ? rank[c.status] : 3)))

  // the large screen follows the first live monitor in the list below
  const watch = shown.find((c) => c.state === 'live')

  return (<>
    <LiveSweepECG className="glass p-4" fallback={watch && (
      <figure>
        <figcaption className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0"><b className="block truncate">{watch.p.name}</b><span className="text-xs text-muted">Open the record for history and notes</span></span>
          <LiquidButton size="sm" variant="ghost" onClick={() => openPatient(watch.p.id)}>Open record</LiquidButton>
        </figcaption>
        <EcgTrace key={watch.p.id} dark monitor state={watch.state} bpm={watch.vitals?.bpm} vitals={watch.vitals} measured={watch.vitals?.source === 'device' ? watch.p.id : undefined} className="!h-64" />
      </figure>
    )} />
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex min-w-0 flex-[1_1_20rem] items-center gap-3">
        <SearchField placeholder="Search patients" onOpen={() => openSearch()} className="min-w-0 max-w-sm flex-1" />
        <SortSelect value={order} onChange={setOrder} />
      </div>
      <Segment wrap label="Filter by status" value={filter} onChange={setFilter} options={(['active', 'all', 'live', 'critical', 'warning', 'normal'] as const).map((id) => ({
        id, label: { all: 'All', active: 'Active', live: 'Live', critical: 'Critical', warning: 'Elevated', normal: 'Normal' }[id], count: cards.filter((c) => passes(c, id)).length,
      }))} />
    </div>
    {error && <Problem message={error} />}
    {!patients ? <Loading /> : shown.length === 0 ? <div className="glass"><Empty icon={Activity} title="Nothing to show" text={filter === 'active' ? 'No monitor is on and no one has signed in during the last 3 hours. Choose All to see everyone.' : 'No patient matches this filter.'} /></div> : (
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {shown.map(({ p, state, vitals, status }, i) => (
          <motion.article key={p.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.03 }}
            whileHover={{ y: -4 }} onClick={() => openPatient(p.id)}
            className={cn('cv-tile pressable glass cursor-pointer p-4', status === 'critical' && '!border-red/60 shadow-[0_0_40px_-12px_rgba(224,82,82,0.6)]')}>
            <div className="flex items-center gap-3">
              <Avatar name={p.name} url={p.avatar_url} />
              <button type="button" className="min-w-0 flex-1 cursor-pointer text-left"><b className="block truncate">{p.name}</b><span className="block truncate text-xs text-muted">{p.email ?? 'No email'}</span></button>
              <MonitorSwitch patient={p} />
            </div>
            <EcgTrace state={state} bpm={vitals?.bpm} vitals={vitals} measured={vitals?.source === 'device' ? p.id : undefined} className="mt-3" />
            <div className="mt-3 flex items-end justify-between">
              <p className={cn('font-mono text-3xl leading-none font-bold', TONE_TEXT[bpmTone(vitals?.bpm, p)])}><RollingNumber value={vitals?.bpm ?? null} fallback="Off" className="!text-current" /><small className="ml-1 text-xs font-medium text-muted">bpm</small></p>
              <div className="text-right text-xs text-muted"><Badge tone={FEED[state].tone} live={state === 'live'}>{FEED[state].label}</Badge>
                <p className="mt-1">HRV {vitals?.hrv != null ? <><RollingNumber value={vitals.hrv} /> ms</> : 'not available'} · <Seen at={p.last_active} name={p.name} now={now} /></p></div>
            </div>
          </motion.article>
        ))}
      </div>
    )}
  </>)
}
