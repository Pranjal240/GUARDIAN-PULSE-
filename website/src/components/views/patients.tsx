'use client'

import { motion } from 'framer-motion'
import { ChevronRight, Users } from 'lucide-react'
import { useState } from 'react'
import { MonitorSwitch, SearchField, ago } from '@/components/staff/parts'
import { useStaff } from '@/components/staff/shell'
import { Loading } from '@/components/ui/ecg-loader'
import { Avatar, Badge, Empty, Problem, Segment, TONE_TEXT } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import { FEED, bpmTone, readFeed, useNow } from '@/components/vitals'
import { cn } from '@/lib/cn'
import { usePatients } from '@/lib/data'

type Filter = 'all' | 'help' | 'on' | 'off'

export default function Patients() {
  const { base, openPatient, openSearch } = useStaff()
  const { data: patients, error } = usePatients()
  const [filter, setFilter] = useState<Filter>('all')
  const now = useNow()
  const match: Record<Filter, (p: NonNullable<typeof patients>[number]) => boolean> = {
    all: () => true, help: (p) => p.needs_support, on: (p) => p.monitor_enabled, off: (p) => !p.monitor_enabled,
  }
  const shown = patients?.filter(match[filter]) ?? []
  const count = (f: Filter) => patients?.filter(match[f]).length

  return (<>
    <div className="flex flex-wrap items-center gap-3">
      <SearchField placeholder="Search by name, email or phone" onOpen={() => openSearch()} className="max-w-md" />
      <span className="flex-1" />
      <Segment label="Filter patients" value={filter} onChange={setFilter} options={[
        { id: 'all', label: 'All', count: count('all') }, { id: 'help', label: 'Needs help', count: count('help') },
        { id: 'on', label: 'Monitoring', count: count('on') }, { id: 'off', label: 'Off', count: count('off') },
      ]} />
    </div>
    {error && <Problem message={error} />}
    {!patients ? <Loading /> : shown.length === 0 ? (
      <div className="glass"><Empty icon={Users} title="No patients here" text={base === '/doctor' && !patients.length ? 'An administrator assigns patients to you.' : 'Try a different filter.'} /></div>
    ) : (
      <ul className="space-y-2.5">
        {shown.map((p, i) => {
          const { state, vitals } = readFeed(p, now)
          return (
            <motion.li key={p.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.025 }}
              onClick={() => openPatient(p.id)}
              className={cn('glass flex cursor-pointer flex-wrap items-center gap-x-5 gap-y-3 p-3.5 transition-colors hover:!border-green/50', p.needs_support && '!border-l-4 !border-l-red')}>
              <div className="flex min-w-[220px] flex-1 items-center gap-3">
                <Avatar name={p.name} url={p.avatar_url} size={44} />
                <span className="min-w-0"><span className="flex items-center gap-2"><b className="truncate">{p.name}</b>{p.needs_support && <Badge tone="red" live>Help</Badge>}</span>
                  <span className="block truncate text-xs text-muted">{p.email ?? p.phone ?? 'No contact'} · seen {ago(p.last_active, now)}</span></span>
              </div>
              <dl className="hidden gap-5 text-center md:flex">
                {([['SpO₂', vitals?.spo2, '%'], ['Stress', vitals?.stress, ''], ['Temp', vitals?.body_temp, '°F']] as const).map(([k, v, u]) => (
                  <div key={k} className="w-14"><dt className="text-[10px] text-muted uppercase">{k}</dt><dd className="font-mono text-sm font-bold">{v ?? '--'}{v != null && u}</dd></div>
                ))}
              </dl>
              <span className={cn('w-20 text-right font-mono text-2xl font-bold', TONE_TEXT[bpmTone(vitals?.bpm, p)])}>{vitals?.bpm ?? '--'}<small className="ml-1 text-[10px] font-medium text-muted">bpm</small></span>
              <span className="w-28"><Badge tone={FEED[state].tone} live={state === 'live'}>{FEED[state].label}</Badge></span>
              <span className="ml-auto flex items-center gap-2">
                <MonitorSwitch patient={p} />
                <LiquidButton size="icon" variant="ghost" aria-label={`Open ${p.name}`} onClick={(e) => { e.stopPropagation(); openPatient(p.id) }}><ChevronRight className="size-5" /></LiquidButton>
              </span>
            </motion.li>
          )
        })}
      </ul>
    )}
  </>)
}
