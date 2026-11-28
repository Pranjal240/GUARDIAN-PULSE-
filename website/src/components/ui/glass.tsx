'use client'

// Shared pieces of the dashboard interface.
import { motion } from 'framer-motion'
import { ArrowUpRight } from 'lucide-react'
import { useId, type ComponentType, type HTMLAttributes, type ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { RollingNumber } from './rolling-number'
import StatsCounter from './stats-counter'

export const EASE = [0.22, 1, 0.36, 1] as const
const SPRING = { type: 'spring', stiffness: 420, damping: 32 } as const
export type Tone = 'beige' | 'green' | 'red' | 'dim' | 'ink'
export const TONE_TEXT: Record<Tone, string> = { beige: 'text-bronze', green: 'text-green', red: 'text-red', dim: 'text-muted', ink: 'text-ink' }
export const TONE_HEX: Record<Tone, string> = { beige: '#b8955f', green: '#17613c', red: '#bf2e28', dim: '#a99370', ink: '#17120d' }
type Icon = ComponentType<{ className?: string }>

/** A card that rises into place once. */
export function Card({ className, children, delay = 0, ...rest }: HTMLAttributes<HTMLElement> & { delay?: number }) {
  return (
    <motion.section {...(rest as object)} initial={{ opacity: 0, y: 28, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }}
      whileHover={{ y: -3, transition: { duration: 0.2 } }} transition={{ duration: 0.4, delay, ease: EASE }} className={cn('glass min-w-0 p-4 sm:p-5', className)}>
      {children}
    </motion.section>
  )
}

export function Head({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <div className="min-w-0 flex-[1_1_12rem]">
        <h2 className="truncate text-[19px] leading-tight font-semibold">{title}</h2>
        {sub && <p className="mt-0.5 text-[13px] text-muted">{sub}</p>}
      </div>
      {children}
    </div>
  )
}

/** Page title whose letters rise into place, with its actions. */
export function PageHead({ title, accent, sub, children }: { title: string; accent?: string; sub?: string; children?: ReactNode }) {
  let n = 0
  const word = (text: string, className?: string) => text.split(' ').map((w, wi) => (
    <span key={wi + w} className={cn('mr-[0.24em] -mb-[0.1em] inline-block overflow-hidden pb-[0.1em] align-top', className)}>
      {[...w].map((c, ci) => (
        <motion.span key={ci} className="inline-block" initial={{ y: '115%' }} animate={{ y: '0%' }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1], delay: 0.04 + n++ * 0.02 }}>{c}</motion.span>
      ))}
    </span>
  ))
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 px-1 pb-1">
      <div className="min-w-0">
        <h1 aria-label={`${title} ${accent ?? ''}`.trim()} className="text-[32px] leading-[1.08] font-bold sm:text-[42px]">
          <span aria-hidden="true">{word(title)}{accent && word(accent, 'text-green')}</span>
        </h1>
        {sub && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} className="mt-1.5 text-muted">{sub}</motion.p>}
      </div>
      {children && <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }} className="flex flex-wrap gap-3 max-sm:grid max-sm:w-full max-sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]">{children}</motion.div>}
    </div>
  )
}

const KPI_BG: Record<Tone, string> = { beige: 'beige-card', green: 'green-card', red: 'red-card', ink: 'ink-card', dim: 'glass text-ink' }

export function Kpi({ icon: I, label, value, suffix, foot, tone = 'dim', delay = 0, onClick, still }: {
  icon: Icon; label: string; value: number | null | undefined; suffix?: string; foot?: string; tone?: Tone; delay?: number; onClick?: () => void
  /** show the number as it is: a clinical reading must never count up through false values */
  still?: boolean
}) {
  const Tag = onClick ? motion.button : motion.div
  const strong = tone === 'green' || tone === 'red' || tone === 'ink'
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -5 }} transition={{ duration: 0.55, delay, ease: EASE }}
      className={cn('group relative flex min-h-[156px] flex-col overflow-hidden rounded-[24px] p-4 text-left shadow-[0_18px_36px_-22px_rgba(40,25,8,0.55)] sm:p-5', onClick && 'cursor-pointer', KPI_BG[tone])}>
      <span className="flex items-start justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-semibold"><I className="size-[18px]" />{label}</span>
        {onClick && (
          <span aria-hidden="true" className={cn('grid size-9 shrink-0 place-items-center rounded-full transition-transform duration-300 group-hover:rotate-45',
            strong ? 'bg-card text-ink' : 'border-[1.5px] border-current')}><ArrowUpRight className="size-[18px]" /></span>
        )}
      </span>
      <span className="mt-auto pt-3 font-display text-[44px] leading-none font-bold tracking-tight sm:text-[50px]">
        {value == null ? <span className="text-2xl">No data</span> : still ? <RollingNumber value={value} className={strong ? '!text-current' : undefined} /> : <StatsCounter value={value} duration={0.9} />}
        {value != null && suffix && <span className="ml-1.5 text-base font-semibold opacity-70">{suffix}</span>}
      </span>
      {foot && <span className="mt-2 text-[13px] font-medium opacity-80">{foot}</span>}
    </Tag>
  )
}

export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} title={label} disabled={disabled}
      onClick={(e) => { e.stopPropagation(); onChange(!on) }}
      className={cn('relative inline-flex h-8 w-[52px] shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors duration-300 after:absolute after:-inset-1.5 disabled:opacity-50',
        on ? 'bg-green' : 'bg-sand shadow-[inset_0_0_0_1.5px_rgba(23,18,13,0.2)]')}>
      <motion.span initial={false} animate={{ x: on ? 20 : 0 }} transition={SPRING}
        className={cn('block size-6 rounded-full shadow-[0_1px_4px_rgba(0,0,0,0.3)]', on ? 'bg-card' : 'bg-red')} />
    </button>
  )
}

export function Segment<T extends string>({ value, options, onChange, label, wrap }: {
  value: T; options: { id: T; label: string; count?: number }[]; onChange: (v: T) => void; label: string
  /** on phones, lay many choices out in rows of three so none is hidden off the side */
  wrap?: boolean
}) {
  const uid = useId()
  return (
    <div role="group" aria-label={label} className={cn('no-scrollbar flex max-w-full gap-0.5 overflow-x-auto rounded-full bg-card p-[5px] max-sm:w-full shadow-[0_0_0_1px_rgba(23,18,13,0.08),0_8px_20px_-14px_rgba(60,40,15,0.5)]', wrap && 'max-sm:flex-wrap max-sm:rounded-[24px]')}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}
          className={cn('relative h-9 cursor-pointer rounded-full px-4 text-[13px] font-semibold whitespace-nowrap transition-colors max-sm:h-10 max-sm:flex-1 max-sm:px-2.5', value === o.id ? 'text-card' : 'text-muted hover:text-ink', wrap && 'max-sm:basis-[31%]')}>
          {value === o.id && <motion.span layoutId={uid} className="ink-card absolute inset-0 rounded-full" transition={SPRING} />}
          <span className="relative">{o.label}{o.count != null && <span className="ml-1.5 font-mono opacity-65">{o.count}</span>}</span>
        </button>
      ))}
    </div>
  )
}

const TINTS = ['#e9c9b0', '#cfdcc2', '#ecd9a8', '#e7beb6', '#d8c6a5', '#bfd3c0']
export function Avatar({ name, url, size = 42 }: { name: string; url?: string | null; size?: number; tone?: Tone }) {
  const initials = name.split(/\s+/).map((w) => w[0] ?? '').join('').slice(0, 2).toUpperCase() || '?'
  const tint = TINTS[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % TINTS.length]
  return (
    <span className="relative grid shrink-0 place-items-center overflow-hidden rounded-full font-bold text-ink/80" style={{ width: size, height: size, fontSize: size * 0.33, background: tint }}>
      {initials}
      {/* eslint-disable-next-line @next/next/no-img-element -- avatar hosts vary */}
      {url && <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover"
        onError={(e) => e.currentTarget.remove()} />}
    </span>
  )
}

const BADGE: Record<Tone, string> = {
  beige: 'bg-[#efdcb2] text-bronze',
  green: 'bg-green/12 text-green',
  red: 'bg-red/12 text-red',
  dim: 'bg-black/[0.06] text-muted',
  ink: 'bg-night text-card',
}
export function Badge({ tone = 'dim', children, live }: { tone?: Tone; children: ReactNode; live?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold tracking-wide whitespace-nowrap uppercase shadow-[inset_0_0_0_1px_currentColor]', BADGE[tone])}>
      {live && <i className="gp-blink size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  )
}

export function Empty({ icon: I, title, text, children }: { icon: Icon; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
      <span className="green-card mb-1 grid size-14 place-items-center rounded-2xl"><I className="size-6" /></span>
      <h3 className="text-base font-semibold">{title}</h3>
      {text && <p className="max-w-sm text-sm text-muted">{text}</p>}
      {children}
    </div>
  )
}

export function Problem({ message }: { message: string }) {
  return (
    <div role="alert" className="rounded-2xl border border-red/40 bg-red/10 px-4 py-3 text-sm text-blood">
      <b className="font-semibold">Couldn’t load data.</b> {message}
    </div>
  )
}
