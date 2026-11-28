'use client'

import { motion } from 'framer-motion'
import { Check, ChevronRight, Phone, Search } from 'lucide-react'
import { ALERT } from '@/components/alert-meta'
import { Avatar, Badge, Switch, TONE_TEXT } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import { cn } from '@/lib/cn'
import { isActiveNow, type Order } from '@/lib/order'
import { actions, type Alert, type Patient } from '@/lib/data'
import { useStaff } from './shell'

export function ago(iso: string | null | undefined, now = Date.now()) {
  if (!iso) return 'never'
  const mins = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000))
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  if (mins < 1440) return `${Math.floor(mins / 60)} h ago`
  const days = Math.floor(mins / 1440)
  return days < 60 ? `${days} day${days > 1 ? 's' : ''} ago` : new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function MonitorSwitch({ patient }: { patient: Patient }) {
  const { me } = useStaff()
  if (me.role !== 'admin' && me.role !== 'doctor') return null
  return <Switch on={patient.monitor_enabled} label={`Monitoring for ${patient.name}: ${patient.monitor_enabled ? 'on' : 'off'}`}
    onChange={(on) => actions.setMonitor(patient.id, on, patient.name)} />
}

export function AlertRow({ alert, index = 0 }: { alert: Alert; index?: number }) {
  const { openPatient } = useStaff()
  const meta = ALERT[alert.type] ?? ALERT.general
  const name = alert.patient?.name ?? 'Unknown patient'
  const open = alert.status === 'active'
  return (
    <motion.div layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 30 }} transition={{ delay: Math.min(index, 8) * 0.03 }}
      className={cn('well flex flex-wrap items-center gap-3 p-3', open && meta.tone === 'red' && '!border-red/45 bg-red/[0.07]')}>
      <span className={cn('grid size-11 shrink-0 place-items-center rounded-2xl bg-black/5', TONE_TEXT[meta.tone])}><meta.icon className="size-5" /></span>
      <span className="min-w-[140px] flex-1">
        <b className="block truncate text-sm">{name}</b>
        <span className="text-xs text-muted"><span className={cn('font-semibold', TONE_TEXT[meta.tone])}>{meta.label}</span> · {ago(alert.created_at)}</span>
      </span>
      <span className="ml-auto flex items-center gap-1.5 max-sm:w-full max-sm:justify-end max-sm:[&>button:first-child]:flex-1">
        {open
          ? <LiquidButton size="sm" variant="accent" onClick={() => actions.resolveAlert(alert.id)}><Check className="size-3.5" />Mark safe</LiquidButton>
          : <Badge tone="green">Resolved {ago(alert.resolved_at)}</Badge>}
        {open && alert.patient?.phone && (
          <LiquidButton size="icon" variant="ghost" aria-label={`Call ${name}`} onClick={() => window.location.assign(`tel:${alert.patient!.phone}`)}><Phone className="size-4" /></LiquidButton>
        )}
        <LiquidButton size="icon" variant="ghost" aria-label={`Open ${name}`} onClick={() => openPatient(alert.patient_id, alert.type === 'support_request' ? 'chat' : 'live')}><ChevronRight className="size-4" /></LiquidButton>
      </span>
    </motion.div>
  )
}

export function PersonLine({ name, sub, url, children }: { name: string; sub?: string | null; url?: string | null; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
      <Avatar name={name} url={url} />
      <span className="min-w-0 flex-[1_1_8rem]"><b className="block truncate text-sm">{name}</b>{sub && <span className="line-clamp-2 text-xs text-muted [overflow-wrap:anywhere]">{sub}</span>}</span>
      {children}
    </div>
  )
}

/** How a list of people is ordered. */
export function SortSelect({ value, onChange }: { value: Order; onChange: (v: Order) => void }) {
  return (
    <select aria-label="Sort the list" className="field !w-auto shrink-0 cursor-pointer font-semibold" value={value} onChange={(e) => onChange(e.target.value as Order)}>
      <option value="active">Active first</option>
      <option value="name">Name A to Z</option>
    </select>
  )
}

/** "Active now", or when the person was last seen. */
export const Seen = ({ at, name, now }: { at: string | null; name: string; now: number }) =>
  isActiveNow({ name, last_active: at }, now) ? <b className="font-semibold text-green">Active now</b> : <>seen {ago(at, now)}</>

/** Looks like a search box, opens the database search. */
export function SearchField({ placeholder, onOpen, className }: { placeholder: string; onOpen: () => void; className?: string }) {
  return (
    <button type="button" onClick={onOpen} className={cn('field flex cursor-pointer items-center gap-2.5 text-left !text-muted hover:!border-green/50', className)}>
      <Search className="size-4 shrink-0" /><span className="flex-1 truncate">{placeholder}</span>
    </button>
  )
}
