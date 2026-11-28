'use client'

// Bedside-monitor strip: a sweeping trace on ECG paper, drawn sample by sample.
// The shape is modelled from the current heart rate; it is not a raw lead signal.
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import { useMonitorWave } from '@/lib/data'
import { ECG_RELEASE_MS, WAVE_POINTS } from '@/lib/ecg-live'
import { beatValue, rhythm } from '@/lib/ecg'
import { frameSeconds } from '@/lib/frame'
import type { FeedState } from '@/lib/vitals'

const NOTE: Record<Exclude<FeedState, 'live'>, string> = { off: 'Monitor off', calculating: 'Calculating…', nosignal: 'No signal' }
const SPEED = 110 // pixels per second

function Sweep({ bpm, color, st }: { bpm: number; color: string; st: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const live = useRef({ bpm, color, st })
  live.current = { bpm, color, st }

  useEffect(() => {
    const el = canvas.current!
    const g = el.getContext('2d')!
    const clock = rhythm()
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let w = 0, h = 0, x = 0, y: number | null = null, frame = 0, last = 0

    const sample = (dt: number) => {
      const { bpm, st } = live.current
      clock.advance(dt, bpm)
      const wander = 0.022 * Math.sin(clock.elapsed * 1.4) + (Math.random() - 0.5) * 0.012
      return h * 0.68 - (beatValue(clock.t, clock.rr, st) + wander) * h * 0.52
    }
    const draw = (seconds: number) => {
      const steps = Math.ceil(seconds * SPEED)
      g.lineWidth = 1.8
      g.lineJoin = g.lineCap = 'round'
      g.strokeStyle = live.current.color
      for (let i = 0; i < steps; i++) {
        // several samples per pixel so the narrow R spike is never skipped
        const nx = x + 1
        g.clearRect(nx, 0, 18, h)
        g.beginPath()
        g.moveTo(x, y ?? h * 0.68)
        for (let k = 1; k <= 4; k++) {
          y = sample(1 / SPEED / 4)
          g.lineTo(x + k / 4, y)
        }
        g.stroke()
        x = nx
        if (x >= w) { x = 0; g.clearRect(0, 0, 18, h) }
      }
    }
    const resize = () => {
      const r = el.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      w = Math.max(1, Math.round(r.width))
      h = Math.max(1, Math.round(r.height))
      el.width = w * dpr
      el.height = h * dpr
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      x = 0
      y = null
      draw((w - 20) / SPEED) // start full, not empty
    }
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop)
      const dt = frameSeconds(now, last || now)
      last = now
      draw(dt)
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
  }, [])

  return <canvas ref={canvas} className="absolute inset-0 size-full" aria-hidden="true" />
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

export function EcgTrace({ state, bpm, className, st = 0, dark = false, measured }: {
  state: FeedState; bpm?: number | null; className?: string
  /** 0..1 ST-segment lift, used to illustrate a blocked artery */
  st?: number
  dark?: boolean
  /** patient whose own monitor supplies the signal: show its trace, not a drawn one */
  measured?: string
}) {
  const live = state === 'live' && !!bpm
  const critical = !!bpm && (bpm < 50 || bpm > 130)
  const color = critical ? (dark ? '#ff6a60' : '#bf2e28') : dark ? '#5fd697' : '#17613c'
  const label = NOTE[state === 'live' ? 'nosignal' : state]
  return (
    <div className={cn('ecg-paper relative h-28 overflow-hidden rounded-2xl', dark && 'ecg-dark', className)} role="img"
      aria-label={live ? `Heart rhythm, ${bpm} beats per minute` : label}>
      {measured && state === 'live' ? <Measured patientId={measured} color={color} /> : live ? <Sweep bpm={bpm} color={color} st={st} /> : (
        <>
          <span className={cn('absolute inset-x-0 top-[68%] border-t-2', state === 'calculating' ? 'border-dashed border-moss/70' : 'border-red/60')} />
          <span className={cn('absolute inset-x-0 top-[28%] mx-auto w-max rounded-full bg-card px-3 py-0.5 font-mono text-[10px] font-bold tracking-[0.2em] uppercase shadow-sm',
            state === 'calculating' ? 'gp-blink text-moss' : 'text-red')}>{label}</span>
        </>
      )}
    </div>
  )
}
