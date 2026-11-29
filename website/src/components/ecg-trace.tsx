'use client'

// Bedside-monitor strip: a sweeping trace on ECG paper, drawn sample by sample.
// The shape is modelled from the current heart rate; it is not a raw lead signal.
import { Heart } from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { cn } from '@/lib/cn'
import { useMonitorWave, type Vitals } from '@/lib/data'
import { ECG_RELEASE_MS, WAVE_POINTS } from '@/lib/ecg-live'
import { monitorSignal } from '@/lib/ecg'
import { frameSeconds } from '@/lib/frame'
import type { FeedState } from '@/lib/vitals'

const NOTE: Record<Exclude<FeedState, 'live'>, string> = { off: 'Monitor off', calculating: 'Calculating…', nosignal: 'No signal' }
const SPEED = 110 // pixels per second on a small strip
const GAP = 18    // blank pixels ahead of the pen

type Signal = Pick<Vitals, 'hrv' | 'resp_rate' | 'heart_rhythm'>

function Sweep({ bpm, color, st, vitals, monitor, heart }: {
  bpm: number; color: string; st: number; vitals?: Signal | null
  /** full bedside view: timed paper, glowing pen and a heart that beats with the trace */
  monitor?: boolean
  heart: RefObject<HTMLSpanElement | null>
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const pen = useRef<HTMLSpanElement>(null)
  const live = useRef({ bpm, color, st, vitals })
  useEffect(() => { live.current = { bpm, color, st, vitals } }, [bpm, color, st, vitals])

  useEffect(() => {
    const el = canvas.current!
    const g = el.getContext('2d')!
    const signal = monitorSignal()
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let w = 0, h = 0, x = 0, y = 0, frame = 0, last = 0, speed = SPEED, perMv = 0, owed = 0

    const draw = (seconds: number, running: boolean) => {
      // whole pixels only; the fraction waits for the next frame, so the speed is the same on every screen
      owed += seconds * speed
      let steps = Math.floor(owed)
      owed -= steps
      const fine = Math.ceil(500 / speed) // samples per pixel, so the narrow R spike is never skipped
      let beaten = false
      while (steps > 0) {
        const run = Math.min(steps, w - x)
        g.clearRect(x + 1, 0, run + GAP, h)
        g.beginPath()
        g.moveTo(x, y)
        for (let i = 0; i < run; i++) {
          for (let k = 1; k <= fine; k++) {
            const { bpm, st, vitals } = live.current
            const s = signal.next(1 / speed / fine, { bpm, st, hrv: vitals?.hrv, resp: vitals?.resp_rate, regularity: vitals?.heart_rhythm })
            beaten ||= s.beat
            y = h * 0.68 - s.mv * perMv
            g.lineTo(x + i + k / fine, y)
          }
        }
        g.lineJoin = 'round'
        g.strokeStyle = live.current.color
        if (monitor) { g.globalAlpha = 0.2; g.lineWidth = 6; g.lineCap = 'butt'; g.stroke() }
        g.globalAlpha = 1
        g.lineWidth = monitor ? 2.1 : 1.8
        g.lineCap = 'round'
        g.stroke()
        x += run
        steps -= run
        if (x >= w) { x = 0; g.clearRect(0, 0, GAP, h) }
      }
      if (pen.current) pen.current.style.transform = `translate(${x - 4}px, ${y - 4}px)`
      if (beaten && running) heart.current?.animate([{ transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' })
    }
    const resize = () => {
      const r = el.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      w = Math.max(1, Math.round(r.width))
      h = Math.max(1, Math.round(r.height))
      el.width = w * dpr
      el.height = h * dpr
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      speed = SPEED
      perMv = h * 0.52
      if (monitor) {
        // the paper is timed: a large square is 0.2 s across and a quarter of a millivolt up
        speed = Math.max(75, Math.min(w / 5, h * 0.6, 140))
        perMv = speed * 0.8
        const big = speed * 0.2, small = big / 5
        el.parentElement!.style.backgroundSize = [big, big, small, small].map((s) => `${s}px ${s}px`).join(', ')
      }
      x = 0
      y = h * 0.68
      owed = 0
      draw((w - GAP) / speed, false) // start full, not empty
    }
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop)
      const dt = frameSeconds(now, last || now)
      last = now
      draw(dt, true)
    }
    const size = new ResizeObserver(resize)
    size.observe(el)
    // a strip that is off screen does no work at all
    const view = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(frame)
      last = 0
      if (e.isIntersecting && !still) frame = requestAnimationFrame(loop)
    })
    view.observe(el)
    return () => { cancelAnimationFrame(frame); size.disconnect(); view.disconnect() }
  }, [monitor, heart])

  return (<>
    <canvas ref={canvas} className="absolute inset-0 size-full" aria-hidden="true" />
    {monitor && <span ref={pen} aria-hidden="true" className="absolute top-0 left-0 size-2 rounded-full motion-reduce:hidden" style={{ background: color, boxShadow: `0 0 12px 3px ${color}` }} />}
  </>)
}

/** The trace a connected monitor really recorded, refreshed with each reading. Never a drawn one. */
function Measured({ patientId, color }: { patientId: string; color: string }) {
  const { data } = useMonitorWave(patientId)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t) }, [])
  const wave = data && now - Date.parse(data.recorded_at) < ECG_RELEASE_MS ? data.motion.wave : undefined
  if (!wave?.length) return <span className="absolute inset-0 grid place-items-center font-mono text-[10px] font-bold tracking-[0.2em] uppercase" style={{ color }}>Waiting for monitor signal</span>
  // wave samples are normalised to about -1..1; 2x gain matches the monitor's default view
  const points = wave.map((v, i) => `${i},${Math.max(2, Math.min(98, 55 - v * 80))}`).join(' ')
  return (
    <svg className="absolute inset-0 size-full" viewBox={`0 0 ${WAVE_POINTS - 1} 100`} preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export function EcgTrace({ state, bpm, className, st = 0, dark = false, measured, vitals, monitor = false, standby = false, standbyLabel = 'Awaiting ECG trigger' }: {
  state: FeedState; bpm?: number | null; className?: string
  /** 0..1 ST-segment lift, used to illustrate a blocked artery */
  st?: number
  dark?: boolean
  /** patient whose own monitor supplies the signal: show its trace, not a drawn one */
  measured?: string
  /** variability, breathing and rhythm that shape the drawn trace */
  vitals?: Signal | null
  /** the large bedside view, with heart rate and paper scale on screen */
  monitor?: boolean
  /** holds a calm standby trace when neither a Bluetooth/Wi-Fi sensor nor staff trigger is active */
  standby?: boolean
  standbyLabel?: string
}) {
  const isMeasured = Boolean(measured && state === 'live')
  const live = !standby && state === 'live' && !!bpm
  const critical = !!bpm && (bpm < 50 || bpm > 130)
  const color = critical ? (dark ? '#ff6a60' : '#bf2e28') : dark ? '#5fd697' : '#17613c'
  const label = standby && state === 'live' ? standbyLabel : NOTE[state === 'live' ? 'nosignal' : state]
  const waiting = state === 'calculating' || (standby && state === 'live')
  const heart = useRef<HTMLSpanElement>(null)
  const drawn = live && !isMeasured
  return (
    <div className={cn('ecg-paper relative h-28 overflow-hidden rounded-2xl', dark && 'ecg-dark', className)} role="img"
      aria-label={live ? `Heart rhythm, ${bpm} beats per minute` : label}>
      {isMeasured ? <Measured patientId={measured!} color={color} /> : live ? <Sweep bpm={bpm} color={color} st={st} vitals={vitals} monitor={monitor} heart={heart} /> : (
        <>
          <span className={cn('absolute inset-x-0 top-[68%] border-t-2', waiting ? 'border-dashed border-moss/60' : 'border-red/60')} />
          <span className={cn('absolute inset-x-0 top-[28%] mx-auto w-max rounded-full bg-card px-3 py-0.5 font-mono text-[10px] font-bold tracking-[0.2em] uppercase shadow-sm',
            waiting ? 'text-moss' : 'text-red', state === 'calculating' && 'gp-blink')}>{label}</span>
        </>
      )}
      {monitor && drawn && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 font-mono" style={{ color }}>
          <span className="absolute top-2.5 left-3 text-[10px] font-bold tracking-[0.2em] uppercase">Lead II</span>
          <p className="absolute top-2 right-3 flex items-center gap-2">
            <span ref={heart} className="inline-flex"><Heart className="size-4 fill-current" /></span>
            <b className="text-3xl leading-none">{bpm}</b><small className="text-xs">bpm</small>
          </p>
          <p className="absolute inset-x-3 bottom-2 flex flex-wrap justify-between gap-x-3 text-[10px] opacity-80"><span>Continuous Lead II</span><span>0.2 s · 0.25 mV per square</span></p>
        </div>
      )}
    </div>
  )
}
