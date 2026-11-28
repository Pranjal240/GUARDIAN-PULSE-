'use client'

import { motion } from 'framer-motion'
import { ChevronRight, Users } from 'lucide-react'
import { useState } from 'react'
import { InvitePatients } from '@/components/care'
import { MonitorSwitch, SearchField, Seen, SortSelect } from '@/components/staff/parts'
import { useStaff } from '@/components/staff/shell'
import { Loading } from '@/components/ui/ecg-loader'
import { Avatar, Badge, Card, Empty, Problem, Segment, TONE_TEXT } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import { FEED, bpmTone, readFeed, useNow } from '@/components/vitals'
import { RollingNumber } from '@/components/ui/rolling-number'
import { cn } from '@/lib/cn'
import { usePatients } from '@/lib/data'
import { byOrder, type Order } from '@/lib/order'
import { isCurrent } from '@/lib/vitals'

type Filter = 'all' | 'active' | 'help' | 'on' | 'off'

export default function Patients() {
  const { base, openPatient, openSearch } = useStaff()
  const { data: patients, error } = usePatients()
  const [filter, setFilter] = useState<Filter>('active')
  const [order, setOrder] = useState<Order>('active')
  const now = useNow()
  const match: Record<Filter, (p: NonNullable<typeof patients>[number]) => boolean> = {
    all: () => true, active: (p) => isCurrent(p, now), help: (p) => p.needs_support, on: (p) => p.monitor_enabled, off: (p) => !p.monitor_enabled,
  }
  const shown = patients?.filter(match[filter]).sort(byOrder<NonNullable<typeof patients>[number]>(order, now, (p) => p, (p) => (p.needs_support ? 0 : 1))) ?? []
  const count = (f: Filter) => patients?.filter(match[f]).length

  return (<>
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex min-w-0 flex-[1_1_20rem] items-center gap-3">
        <SearchField placeholder="Search patients" onOpen={() => openSearch()} className="min-w-0 max-w-md flex-1" />
        <SortSelect value={order} onChange={setOrder} />
      </div>
      <Segment wrap label="Filter patients" value={filter} onChange={setFilter} options={[
        { id: 'active', label: 'Last 3 h', count: count('active') }, { id: 'all', label: 'All', count: count('all') }, { id: 'help', label: 'Needs help', count: count('help') },
        { id: 'on', label: 'Monitoring', count: count('on') }, { id: 'off', label: 'Off', count: count('off') },
      ]} />
    </div>
    {error && <Problem message={error} />}
    {base === '/doctor' && <Card><InvitePatients /></Card>}
    {!patients ? <Loading /> : shown.length === 0 ? (
      <div className="glass"><Empty icon={Users} title="No patients here" text={base === '/doctor' && !patients.length ? 'Invite a patient above, or ask them to choose you in their panel.' : filter === 'active' ? 'No one has signed in during the last 3 hours. Choose All to see everyone.' : 'Try a different filter.'} /></div>
    ) : (
      <ul className="space-y-2.5">
        {shown.map((p, i) => {
          const { state, vitals } = readFeed(p, now)
          return (
            <motion.li key={p.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.025 }}
              onClick={() => openPatient(p.id)}
              className={cn('cv-row pressable glass flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-3 p-3.5 sm:gap-x-5 transition-colors hover:!border-green/50', p.needs_support && '!border-l-4 !border-l-red')}>
              <div className="flex min-w-[220px] flex-1 items-center gap-3">
                <Avatar name={p.name} url={p.avatar_url} size={44} />
                <span className="min-w-0"><span className="flex items-center gap-2"><b className="truncate">{p.name}</b>{p.needs_support && <Badge tone="red" live>Help</Badge>}</span>
                  <span className="block truncate text-xs text-muted"><Seen at={p.last_active} name={p.name} now={now} /> · {p.email ?? p.phone ?? 'No contact'}</span></span>
              </div>
              <dl className="hidden gap-5 text-center md:flex">
                {([['SpO₂', vitals?.spo2, '%', 0], ['Stress', vitals?.stress, '', 0], ['Temp', vitals?.body_temp, '°F', 1]] as const).map(([k, v, u, dec]) => (
                  <div key={k} className="w-14"><dt className="text-[10px] text-muted uppercase">{k}</dt><dd className="font-mono text-sm font-bold"><RollingNumber value={v ?? null} decimals={dec} fallback="Off" />{v != null && u}</dd></div>
                ))}
              </dl>
              <span className={cn('font-mono text-2xl font-bold sm:w-20 sm:text-right', TONE_TEXT[bpmTone(vitals?.bpm, p)])}><RollingNumber value={vitals?.bpm ?? null} fallback="Off" className="!text-current" /><small className="ml-1 text-[10px] font-medium text-muted">bpm</small></span>
              <span className="sm:w-28"><Badge tone={FEED[state].tone} live={state === 'live'}>{FEED[state].label}</Badge></span>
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
