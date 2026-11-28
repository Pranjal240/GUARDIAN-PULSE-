'use client'

import { motion } from 'framer-motion'
import { Activity } from 'lucide-react'
import { useState } from 'react'
import { EcgTrace } from '@/components/ecg-trace'
import { LiveSweepECG } from '@/components/live-sweep-ecg'
import { MonitorSwitch, SearchField, ago } from '@/components/staff/parts'
import { useStaff } from '@/components/staff/shell'
import { Loading } from '@/components/ui/ecg-loader'
import { Avatar, Badge, Empty, Problem, Segment, TONE_TEXT } from '@/components/ui/glass'
import { FEED, bpmTone, readFeed, useNow } from '@/components/vitals'
import { cn } from '@/lib/cn'
import { usePatients } from '@/lib/data'
import { bpmStatus } from '@/lib/vitals'

type Filter = 'all' | 'live' | 'critical' | 'warning' | 'normal'

export default function HeartMonitor() {
  const { openPatient, openSearch } = useStaff()
  const { data: patients, error } = usePatients()
  const [filter, setFilter] = useState<Filter>('all')
  const now = useNow()
  const cards = (patients ?? []).map((p) => {
    const feed = readFeed(p, now)
    return { p, ...feed, status: feed.vitals?.bpm ? bpmStatus(feed.vitals.bpm, p) : null }
  })
  const passes = (c: (typeof cards)[number], f: Filter) => f === 'all' || (f === 'live' ? c.state === 'live' : c.status === f)
  const rank = { critical: 0, warning: 1, normal: 2 }
  // most urgent first, then live, then everyone else
  const shown = cards.filter((c) => passes(c, filter)).sort((a, b) => (a.status ? rank[a.status] : 3) - (b.status ? rank[b.status] : 3))

  return (<>
    <section className="mb-4">
      <LiveSweepECG />
    </section>
    <div className="flex flex-wrap items-center gap-3">
      <SearchField placeholder="Search patients" onOpen={() => openSearch()} className="max-w-sm" />
      <span className="flex-1" />
      <Segment label="Filter by status" value={filter} onChange={setFilter} options={(['all', 'live', 'critical', 'warning', 'normal'] as const).map((id) => ({
        id, label: { all: 'All', live: 'Live', critical: 'Critical', warning: 'Elevated', normal: 'Normal' }[id], count: cards.filter((c) => passes(c, id)).length,
      }))} />
    </div>
    {error && <Problem message={error} />}
    {!patients ? <Loading /> : shown.length === 0 ? <div className="glass"><Empty icon={Activity} title="Nothing to show" text="No patient matches this filter." /></div> : (
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {shown.map(({ p, state, vitals, status }, i) => (
          <motion.article key={p.id} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.03 }}
            whileHover={{ y: -4 }} onClick={() => openPatient(p.id)}
            className={cn('glass cursor-pointer p-4', status === 'critical' && '!border-red/60 shadow-[0_0_40px_-12px_rgba(224,82,82,0.6)]')}>
            <div className="flex items-center gap-3">
              <Avatar name={p.name} url={p.avatar_url} />
              <button type="button" className="min-w-0 flex-1 cursor-pointer text-left"><b className="block truncate">{p.name}</b><span className="block truncate text-xs text-muted">{p.email ?? 'No email'}</span></button>
              <MonitorSwitch patient={p} />
            </div>
            <EcgTrace state={state} bpm={vitals?.bpm} className="mt-3" />
            <div className="mt-3 flex items-end justify-between">
              <p className={cn('font-mono text-3xl leading-none font-bold', TONE_TEXT[bpmTone(vitals?.bpm, p)])}>{vitals?.bpm ?? '--'}<small className="ml-1 text-xs font-medium text-muted">bpm</small></p>
              <div className="text-right text-xs text-muted"><Badge tone={FEED[state].tone} live={state === 'live'}>{FEED[state].label}</Badge>
                <p className="mt-1">HRV {vitals?.hrv ?? '--'} ms · seen {ago(p.last_active, now)}</p></div>
            </div>
          </motion.article>
        ))}
      </div>
    )}
  </>)
}
