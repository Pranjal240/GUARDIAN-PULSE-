'use client'

// Charts in the dashboard style. One series per chart; every value is also readable as text.
import { motion } from 'framer-motion'
import { useId, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import { EASE, TONE_HEX, type Tone } from './glass'
import { RollingNumber } from './rolling-number'

type Bar = { label: string; value: number | null }
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Rounded pill bars (hatched where nothing is recorded) with a floating read-out. */
export function Bars({ data, unit, label, tone = () => 'green', height = 190 }: {
  data: Bar[]; unit: string; label: string; tone?: (bar: Bar, index: number) => Tone; height?: number
}) {
  const [picked, setPicked] = useState<number | null>(null)
  const area = useRef<HTMLDivElement>(null)
  const peak = data.reduce((best, d, i) => ((d.value ?? 0) >= (data[best]?.value ?? 0) ? i : best), 0)
  const sel = clamp(picked ?? peak, 0, Math.max(0, data.length - 1))
  const max = Math.max(1, ...data.map((d) => d.value ?? 0))
  const current = data[sel]
  if (!current) return null
  const text = current.value == null ? 'No records' : `${current.value} ${unit}`
  const pick = (x: number) => {
    const r = area.current?.getBoundingClientRect()
    if (r) setPicked(clamp(Math.floor(((x - r.left) / r.width) * data.length), 0, data.length - 1))
  }
  const thin = data.length > 16
  return (
    <figure>
      <figcaption className="flex items-baseline gap-2" aria-live="polite">
        <b className="font-display text-[32px] leading-none font-bold">{current.value ?? 0}</b>
        <span className="text-[13px] font-medium text-muted">{current.value == null ? 'no records' : unit} · {current.label}</span>
      </figcaption>
      <div ref={area} role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={data.length - 1} aria-valuenow={sel}
        aria-valuetext={`${current.label}: ${text}`}
        onPointerDown={(e) => pick(e.clientX)} onPointerMove={(e) => pick(e.clientX)} onPointerLeave={() => setPicked(null)}
        onKeyDown={(e) => {
          const step = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 } as Record<string, number>)[e.key]
          if (step) { e.preventDefault(); setPicked(clamp(sel + step, 0, data.length - 1)) }
        }}
        className={cn('mt-5 flex touch-pan-y items-end', thin ? 'gap-[3px]' : 'gap-2')} style={{ height }}>
        {data.map((d, i) => {
          const empty = !d.value
          return (
            <div key={d.label} className="flex h-full min-w-0 flex-1 items-end justify-center">
              <div className="w-full max-w-14 overflow-hidden rounded-full" style={{ height: empty ? '38%' : `${Math.max(9, (d.value! / max) * 100)}%` }}>
                <motion.div className={cn('size-full rounded-full', empty && 'hatch')} initial={{ y: '101%' }} animate={{ y: '0%', opacity: i === sel ? 1 : empty ? 0.6 : 0.72 }}
                  transition={{ y: { duration: 0.9, delay: 0.1 + i * 0.03, ease: [0.16, 1, 0.3, 1] } }}
                  style={empty ? undefined : { background: TONE_HEX[tone(d, i)] }} />
              </div>
            </div>
          )
        })}
      </div>
      <div className="mt-2.5 flex justify-between gap-1 text-[11px] font-semibold text-muted" aria-hidden="true">
        {data.length <= 8
          ? data.map((d) => <span key={d.label} className="min-w-0 flex-1 truncate text-center">{d.label}</span>)
          : [0, Math.floor((data.length - 1) / 2), data.length - 1].map((i) => <span key={i}>{data[i].label}</span>)}
      </div>
      <div className="sr-only"><table><caption>{label}</caption><tbody>
        {data.map((d) => <tr key={d.label}><th>{d.label}</th><td>{d.value ?? 'no records'}</td></tr>)}
      </tbody></table></div>
    </figure>
  )
}

/** Ranked horizontal meters with the number printed on each row. */
export function Meters({ rows }: { rows: { label: string; value: number; tone?: Tone; note?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul className="flex flex-col gap-3.5">
      {rows.map((r, i) => (
        <li key={r.label}>
          <div className="flex justify-between gap-3 text-[13.5px] font-semibold"><span className="truncate">{r.label}</span><RollingNumber value={r.value} className="font-mono" /></div>
          <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-sand/45">
            <motion.div className="h-full rounded-full" style={{ background: TONE_HEX[r.tone ?? 'green'] }} initial={false}
              animate={{ width: `${(r.value / max) * 100}%` }} transition={{ duration: 0.65, delay: i * 0.03, ease: EASE }} />
          </div>
          {r.note && <p className="mt-1 text-[12px] text-muted">{r.note}</p>}
        </li>
      ))}
    </ul>
  )
}

/** Semicircle split into shares of a whole, with the leading share in the middle. */
export function HalfDial({ parts, caption }: { parts: { label: string; value: number; tone: Tone | 'hatch' }[]; caption: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const total = parts.reduce((s, p) => s + p.value, 0)
  const lead = total ? Math.round((parts[0].value / total) * 100) : 0
  const D = 'M32 122a98 98 0 0 1 196 0'
  const segs = parts.reduce<{ label: string; value: number; tone: Tone | 'hatch'; length: number; offset: number }[]>((acc, p) => {
    const length = total ? (p.value / total) * 100 : 0
    const prev = acc[acc.length - 1]
    const offset = prev ? prev.offset - prev.length : 0
    return [...acc, { ...p, length, offset }]
  }, [])
  return (
    <div>
      <div className="relative mx-auto w-full max-w-[300px]" role="img" aria-label={`${caption}: ${parts.map((p) => `${p.label} ${p.value}`).join(', ')}`}>
        <svg viewBox="0 0 260 146" className="w-full overflow-visible" aria-hidden="true">
          <defs><pattern id={id} patternUnits="userSpaceOnUse" width="8" height="8"><rect width="8" height="8" fill="#ecdfc6" /><path d="M-2 2l4-4M0 8l8-8M6 10l4-4" stroke="#a99370" strokeWidth="2" /></pattern></defs>
          <path d={D} pathLength={100} fill="none" strokeWidth="42" strokeLinecap="round" stroke="#e6d8bf" />
          {[...segs].reverse().map((s, i) => (
            <motion.path key={s.label} d={D} pathLength={100} fill="none" strokeWidth="42" strokeLinecap="round"
              stroke={s.tone === 'hatch' ? `url(#${id})` : TONE_HEX[s.tone]}
              initial={{ strokeDasharray: '0 100', strokeDashoffset: 0, opacity: 0 }}
              animate={{ strokeDasharray: `${s.length} 100`, strokeDashoffset: s.offset, opacity: s.length < 0.5 ? 0 : 1 }}
              transition={{ duration: 1.2, delay: 0.25 + i * 0.08, ease: [0.65, 0, 0.35, 1] }} />
          ))}
        </svg>
        <p className="absolute inset-x-0 bottom-0 grid justify-items-center"><b className="font-display text-[44px] leading-none font-bold">{lead}%</b><span className="mt-1 text-[13px] text-muted">{caption}</span></p>
      </div>
      <ul className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-2 text-[13px] text-muted">
        {parts.map((p) => (
          <li key={p.label} className="inline-flex items-center gap-2"><i className={cn('size-3.5 rounded-full', p.tone === 'hatch' && 'hatch')} style={p.tone === 'hatch' ? undefined : { background: TONE_HEX[p.tone] }} />{p.label} <b className="font-mono text-ink">{p.value}</b></li>
        ))}
      </ul>
    </div>
  )
}

/** Line through timed readings, with a hover read-out. */
export function Trend({ points, unit, label, className }: { points: { at: string; value: number }[]; unit: string; label: string; className?: string }) {
  const id = useId()
  const [hover, setHover] = useState<number | null>(null)
  if (points.length < 2) return <div className="hatch grid min-h-40 place-items-center rounded-2xl"><p className="rounded-full bg-card px-4 py-1.5 text-sm font-semibold text-muted">No readings in this period</p></div>
  const t0 = Date.parse(points[0].at), span = Math.max(1, Date.parse(points[points.length - 1].at) - t0)
  const lo = Math.min(...points.map((p) => p.value)) - 4, hi = Math.max(...points.map((p) => p.value)) + 4
  const x = (p: { at: string }) => ((Date.parse(p.at) - t0) / span) * 600
  const y = (v: number) => 160 - ((v - lo) / (hi - lo)) * 160
  const line = points.map((p) => `${x(p).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')
  const sel = points[hover ?? points.length - 1] ?? points[points.length - 1]
  const when = (s: string) => new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  return (
    <figure className={className}>
      <figcaption className="flex items-baseline gap-2"><b className="font-display text-[32px] leading-none font-bold">{sel.value}</b>
        <span className="text-[13px] text-muted">{unit} · {when(sel.at)}</span></figcaption>
      <svg viewBox="0 0 600 160" preserveAspectRatio="none" role="img" aria-label={`${label}: ${points.length} readings from ${lo + 4} to ${hi - 4} ${unit}`}
        className="mt-3 h-40 w-full touch-pan-y overflow-visible" onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          const at = ((e.clientX - r.left) / r.width) * 600
          let best = 0
          points.forEach((p, i) => { if (Math.abs(x(p) - at) < Math.abs(x(points[best]) - at)) best = i })
          setHover(best)
        }}>
        <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#17613c" stopOpacity=".3" /><stop offset="1" stopColor="#17613c" stopOpacity="0" /></linearGradient></defs>
        {[40, 80, 120].map((g) => <line key={g} x1="0" x2="600" y1={g} y2={g} stroke="rgba(23,18,13,0.09)" vectorEffect="non-scaling-stroke" />)}
        <polygon points={`0,160 ${line} 600,160`} fill={`url(#${id})`} />
        <motion.polyline points={line} fill="none" stroke="#17613c" strokeWidth="2.4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" initial={false} animate={{ opacity: 1 }} transition={{ duration: 0.4 }} />
        <line x1={x(sel)} x2={x(sel)} y1="0" y2="160" stroke="#bf2e28" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
      </svg>
    </figure>
  )
}

/** Dial for a single vital: green → beige → red. */
const A0 = 150, SWEEP = 240, CX = 150, CY = 140, R = 112
const pt = (deg: number) => [CX + R * Math.cos((deg * Math.PI) / 180), CY + R * Math.sin((deg * Math.PI) / 180)]
const arc = () => { const [x0, y0] = pt(A0), [x1, y1] = pt(A0 + SWEEP); return `M${x0} ${y0} A${R} ${R} 0 1 1 ${x1} ${y1}` }

export function Gauge({ value, min, max, unit, caption, tone = 'green', className }: {
  value: number | null; min: number; max: number; unit: string; caption: string; tone?: Tone; className?: string
}) {
  const id = useId()
  const f = value == null ? 0 : clamp((value - min) / (max - min), 0, 1)
  const [kx, ky] = pt(A0 + SWEEP * f)
  return (
    <div className={cn('relative mx-auto w-full max-w-[320px]', className)} role="img" aria-label={`${caption}: ${value ?? 'no reading'} ${unit}`}>
      <svg viewBox="0 0 300 230" className="w-full overflow-visible" aria-hidden="true">
        <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1="40" x2="260" y1="0" y2="0">
          <stop offset="0" stopColor="#0d3a25" /><stop offset=".45" stopColor="#17613c" /><stop offset=".75" stopColor="#c9a15f" /><stop offset="1" stopColor="#bf2e28" />
        </linearGradient></defs>
        <path d={arc()} fill="none" stroke={`url(#${id})`} strokeWidth="16" strokeLinecap="round" opacity=".18" />
        <motion.path d={arc()} fill="none" stroke={`url(#${id})`} strokeWidth="16" strokeLinecap="round" initial={false}
          animate={{ pathLength: f, opacity: value == null ? 0 : 1 }} transition={{ duration: 0.7, ease: EASE }} />
        {value != null && (<motion.circle r="10" fill="#fbf5ea" stroke={TONE_HEX[tone]} strokeWidth="5" initial={false} animate={{ cx: kx, cy: ky }} transition={{ duration: 0.7, ease: EASE }} />)}
        <g fill="#6d6052" fontSize="12" fontWeight="700"><text x="42" y="222" textAnchor="middle">{min}</text><text x="258" y="222" textAnchor="middle">{max}</text></g>
      </svg>
      <div className="pointer-events-none absolute inset-x-0 top-[34%] flex flex-col items-center">
        <small className="text-[11px] font-bold tracking-[0.1em] text-muted uppercase">{caption}</small>
        <b className={cn('mt-1 font-display leading-none font-bold', value == null ? 'py-3 text-[26px]' : 'text-[64px]')} style={{ color: value == null ? '#8a7c69' : TONE_HEX[tone] }}>
          <RollingNumber value={value} fallback="No data" className="!text-current" />
        </b>
        <span className="mt-1.5 text-xs text-muted">{unit}</span>
      </div>
    </div>
  )
}
