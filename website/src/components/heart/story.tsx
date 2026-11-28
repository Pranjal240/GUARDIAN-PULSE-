'use client'

// The story of Guardian Pulse, told round one heart. The page scrolls normally; the heart stays beside
// the reader and turns, opens, speeds up or loses an artery to match the board in view. Every board
// lets the visitor try the idea rather than watch it.
import { AnimatePresence, motion } from 'framer-motion'
import { Activity, ArrowDown, BellRing, Camera, LayoutGrid, LogIn, MapPin, MessageSquare, Phone, Play, ShieldCheck, Siren } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { EcgTrace } from '@/components/ecg-trace'
import FlipFadeText from '@/components/ui/flip-fade-text'
import LiquidButton from '@/components/ui/liquid-button'
import { cn } from '@/lib/cn'
import { contraction, rhythm } from '@/lib/ecg'
import { frameSeconds } from '@/lib/frame'
import { bpmStatus } from '@/lib/vitals'
import { PART, createHeart, type Heart, type HeartState } from './engine'

const CHAPTERS = [
  { id: 'welcome', name: 'Welcome', bg: '#15110d', tint: [0.5, 0.22, 0.12], dark: true },
  { id: 'listen', name: 'It listens', bg: '#e6d8bf', tint: [0.85, 0.68, 0.45], dark: false },
  { id: 'try', name: 'It warns', bg: '#0b2f20', tint: [0.18, 0.7, 0.42], dark: true },
  { id: 'attack', name: 'Heart attack', bg: '#2b0c0a', tint: [0.75, 0.14, 0.09], dark: true },
  { id: 'sos', name: 'It brings help', bg: '#15110d', tint: [0.6, 0.18, 0.12], dark: true },
  { id: 'begin', name: 'Begin', bg: '#e6d8bf', tint: [0.85, 0.68, 0.45], dark: false },
] as const
const N = CHAPTERS.length

type Key = Pick<HeartState, 'spin' | 'el' | 'size' | 'ox' | 'oy' | 'xray' | 'arteries'> & { bpm: number }
const base = { el: 0.04, ox: 0, oy: -0.03, xray: 0, arteries: 0, bpm: 68 }
// wide screens: the heart takes the side the board leaves free
const WIDE: Key[] = [
  { ...base, spin: -0.4, size: 0.78, ox: 0.46, oy: -0.07 },
  { ...base, spin: 0.2, size: 0.76, ox: -0.46, oy: -0.06, xray: 0.55, bpm: 62 },
  { ...base, spin: -0.25, size: 0.78, ox: 0.46, oy: -0.06 },
  { ...base, spin: 0.38, size: 0.76, ox: -0.46, oy: -0.06, arteries: 1, bpm: 70 },
  { ...base, spin: -0.5, size: 0.76, ox: 0.46, oy: -0.06, arteries: 0.35, bpm: 96 },
  { ...base, spin: 0, size: 0.52, oy: 0.34, bpm: 62 },
]
// tall screens: the heart rests above the board
const TALL: Partial<Key>[] = [
  { size: 0.61, ox: 0, oy: 0.45 }, { size: 0.68, ox: 0, oy: 0.44 }, { size: 0.68, ox: 0, oy: 0.44 },
  { size: 0.68, ox: 0, oy: 0.44 }, { size: 0.68, ox: 0, oy: 0.44 }, { size: 0.62, ox: 0, oy: 0.46 },
]

const PARTS = [
  { id: 'pacemaker', part: -1, label: 'Pacemaker', text: 'The sinus node starts every beat. Its pace is the heart rate Guardian Pulse shows you.' },
  { id: 'leftVentricle', part: PART.leftVentricle, label: 'Main pump', text: 'The left ventricle drives blood to your body. Each squeeze is the tall spike on the trace.' },
  { id: 'aorta', part: PART.aorta, label: 'Aorta', text: 'Carries oxygen-rich blood away. Oxygen and blood pressure are read beside your heart rate.' },
  { id: 'lad', part: PART.lad, label: 'Coronary arteries', text: 'They feed the heart itself. When one closes, that is a heart attack.' },
]
const ALSO = ['Heart rate variability', 'Blood oxygen', 'Blood pressure', 'Temperature', 'Breathing', 'Stress', 'Tremor', 'Seizure risk']
const PRESETS = [['Too slow', 42], ['Resting', 68], ['Exercise', 118], ['Too fast', 156]] as const
const STAGES = [
  { label: 'Healthy', text: 'Blood moves freely through the coronary arteries and the heart muscle gets its oxygen.' },
  { label: 'Plaque builds', text: 'Fat and cholesterol collect in the artery wall and slowly narrow it. Often nothing is felt yet.' },
  { label: 'Clot blocks', text: 'The plaque cracks and a clot closes the artery. The muscle beyond it starts to starve: a heart attack.' },
]
const ATTACK_AT = [0, 0.18, 1]
const SIGNS = ['Chest pain or pressure', 'Pain in arm, jaw, neck or back', 'Short of breath', 'Cold sweat or nausea']
const RISKS = ['Blood pressure', 'Cholesterol', 'Smoking', 'Diabetes', 'Weight', 'Inactivity', 'Family history', 'Age']
const SOS = [
  { icon: MapPin, t: 'Your SOS goes out', d: 'With your location, from one tap.' },
  { icon: BellRing, t: 'Your care team is alerted', d: 'It appears at once on their dashboard.' },
  { icon: MessageSquare, t: 'A chat opens', d: 'You can message them straight away.' },
  { icon: Camera, t: 'They can see you', d: 'Live camera, if you allow it.' },
]

const clamp01 = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x)
const smooth = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t) }
const near = (coord: number, chapter: number) => clamp01((1 - Math.abs(coord - chapter)) * 1.6 - 0.3)

export default function HeartStory({ signedIn, onEnter, goTo }: { signedIn: boolean; onEnter: () => void; goTo: (id: string) => void }) {
  const root = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const layers = useRef<(HTMLDivElement | null)[]>([])
  const marker = useRef<HTMLDivElement>(null)
  const opening = useRef<HTMLDivElement>(null)
  const [chapter, setChapter] = useState(0)
  const [status, setStatus] = useState<'loading' | 'ready' | 'unsupported'>('loading')
  const [part, setPart] = useState(0)
  const [rate, setRate] = useState(68)
  const [stage, setStage] = useState(0)
  const live = useRef({ part, rate, stage })
  live.current = { part, rate, stage }

  useEffect(() => {
    const el = canvas.current!, sec = root.current!
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const boards = [...sec.querySelectorAll<HTMLElement>('[data-chapter]')]
    let heart: Heart | null = null, alive = true, frame = 0, last = performance.now(), born = 0, time = 0
    let coord = -1, shown = -1, attack = 0, focusAmount = 0, focusPart = -1, spent = 0, counted = 0
    const clock = rhythm()
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 }

    const open = () => createHeart(el).then((h) => {
      if (!alive) return h?.destroy()
      heart = h
      born = performance.now()
      setStatus(h ? 'ready' : 'unsupported')
    }).catch((e) => { console.error('heart:', e); if (alive) setStatus('unsupported') })
    // phones and busy graphics drivers can drop the context: rebuild when it comes back
    const lost = (e: Event) => { e.preventDefault(); heart = null; setStatus('loading') }
    el.addEventListener('webglcontextlost', lost)
    el.addEventListener('webglcontextrestored', open)
    open()
    const size = new ResizeObserver(() => heart?.resize())
    size.observe(el)
    const move = (e: PointerEvent) => { pointer.tx = (e.clientX / innerWidth) * 2 - 1; pointer.ty = (e.clientY / innerHeight) * 2 - 1 }
    window.addEventListener('pointermove', move, { passive: true })

    /** Position in the story: a whole number when that board is centred on screen. */
    const read = () => {
      const middle = innerHeight / 2
      const at = boards.map((b) => { const r = b.getBoundingClientRect(); return r.top + r.height / 2 })
      if (middle <= at[0]) return 0
      for (let i = 0; i < at.length - 1; i++) if (middle < at[i + 1]) return i + (middle - at[i]) / (at[i + 1] - at[i])
      return at.length - 1
    }

    const loop = (now: number) => {
      frame = requestAnimationFrame(loop)
      const dt = frameSeconds(now, last)
      last = now
      const ease = (speed: number) => 1 - Math.exp(-dt * speed)
      if (!still) time += dt
      const target = read()
      coord = coord < 0 || still ? target : coord + (target - coord) * ease(9)
      const nearest = Math.round(coord)
      if (nearest !== shown) { shown = nearest; setChapter(nearest) }
      if (opening.current) {
        opening.current.style.opacity = String(clamp01(1 - coord * 2.8))
        opening.current.style.visibility = coord > 0.36 ? 'hidden' : ''
      }
      layers.current.forEach((layer, k) => { if (layer && k) layer.style.opacity = String(smooth((coord - k + 0.8) / 0.6)) })
      if (!heart) return
      // average real frame time, ignoring stalls and hidden tabs
      if (now - born > 3000 && dt < 0.05) { spent += dt; counted++ }
      if (counted === 90) { if (spent / counted > 0.021) heart.lighten(); spent = counted = 0 }

      const W = el.clientWidth, H = el.clientHeight, tall = H > W * 1.05
      const i = Math.min(N - 2, Math.floor(coord)), f = coord - i
      const e = smooth((f - 0.08) / 0.84) // the heart settles while a board is being read
      const a = { ...WIDE[i], ...(tall ? TALL[i] : {}) }, b = { ...WIDE[i + 1], ...(tall ? TALL[i + 1] : {}) }
      const mix = (k: keyof Key) => a[k] + (b[k] - a[k]) * e
      const pick = live.current

      attack += (ATTACK_AT[pick.stage] - attack) * ease(2.4)
      const attacking = near(coord, 3)
      // the last stretch turns the heart into a heartbeat line, then into the shield
      const toLine = i === N - 2 ? smooth(f / 0.5) : 0
      const toLogo = i === N - 2 ? smooth((f - 0.46) / 0.5) : 0
      const flat = Math.max(toLine, toLogo)

      let bpm = mix('bpm')
      bpm += (pick.rate - bpm) * near(coord, 2)
      bpm += (104 - bpm) * attack * attacking
      if (!still) clock.advance(dt, bpm)
      const squeeze = still ? { atria: 0, ventricles: 0 } : contraction(clock.t)

      const listening = near(coord, 1)
      const wanted = listening > 0.5 ? PARTS[pick.part].part : -1
      // fade one highlight out before the next comes in
      if (wanted !== focusPart) { focusAmount -= dt * 4; if (focusAmount <= 0) { focusAmount = 0; focusPart = wanted } }
      else focusAmount = Math.min(1, focusAmount + dt * 2.6)

      pointer.x += (pointer.tx - pointer.x) * ease(3)
      pointer.y += (pointer.ty - pointer.y) * ease(3)
      const sway = still ? 0 : (pointer.x * 0.2 + Math.sin(time * 0.32) * 0.08) * (1 - flat)
      const bgA = CHAPTERS[i].tint, bgB = CHAPTERS[i + 1].tint
      const state: HeartState = {
        spin: mix('spin') + sway, el: mix('el') + (still ? 0 : pointer.y * 0.06 * (1 - flat)),
        // it eases forward as it fades in, rather than bursting together over the headline
        size: mix('size') * (still ? 1 : 0.9 + 0.1 * smooth((now - born) / 1800)), ox: mix('ox'), oy: mix('oy') + (still ? 0 : Math.sin(time * 0.7) * 0.008),
        atria: squeeze.atria, ventricles: squeeze.ventricles, time,
        assemble: 1,
        toLine, toLogo, xray: mix('xray'), arteries: mix('arteries'), attack: attack * attacking,
        focus: focusPart, focusAmount,
        tint: [0, 1, 2].map((c) => bgA[c] + (bgB[c] - bgA[c]) * e) as [number, number, number],
      }
      heart.draw(state)

      const spot = listening > 0.02 ? PARTS[pick.part].id : attacking > 0.02 && pick.stage === 2 ? 'blockage' : null
      const m = marker.current!
      if (spot) {
        const p = heart.project(heart.info.anchors[spot])
        m.style.transform = `translate(${p.x}px, ${p.y}px)`
        m.style.opacity = String(spot === 'blockage' ? attacking : listening)
      } else m.style.opacity = '0'
    }
    // only animate while the story is on screen
    const view = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame)
      if (entry.isIntersecting) { last = performance.now(); frame = requestAnimationFrame(loop) }
    })
    view.observe(sec)

    return () => {
      alive = false
      cancelAnimationFrame(frame)
      view.disconnect()
      size.disconnect()
      window.removeEventListener('pointermove', move)
      el.removeEventListener('webglcontextlost', lost)
      el.removeEventListener('webglcontextrestored', open)
      heart?.destroy()
    }
  }, [])

  const dark = CHAPTERS[chapter].dark
  const enterLabel = signedIn ? 'Open my panel' : 'Get started'
  const verdict = bpmStatus(rate)

  return (
    <section ref={root} id="story" aria-label="How Guardian Pulse watches over a heart" className="relative isolate">
      <div className="sticky top-0 h-[100svh] w-full overflow-hidden">
        {CHAPTERS.map((c, k) => <div key={c.id} ref={(n) => { layers.current[k] = n }} aria-hidden="true" className={cn('absolute inset-0', k && 'will-change-[opacity]')} style={{ background: c.bg, opacity: k ? 0 : 1 }} />)}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(90%_75%_at_50%_45%,transparent_45%,rgba(15,8,4,0.22)_100%)]" />
        <canvas ref={canvas} aria-label="Three-dimensional beating human heart" role="img" className={cn('absolute inset-0 size-full transition-opacity duration-1000', status === 'ready' ? 'opacity-100' : 'opacity-0')} />
        <div ref={marker} aria-hidden="true" className="pointer-events-none absolute top-0 left-0 -mt-4 -ml-4 grid size-8 place-items-center opacity-0">
          <span className="gp-ripple absolute inset-0 rounded-full border-2 border-[#f2d9a6]" />
          <span className="size-3.5 rounded-full border-2 border-card bg-night shadow-[0_0_14px_rgba(0,0,0,0.6)]" />
        </div>
        {/* a picture of the heart while the 3D one loads, and in its place where 3D graphics are unavailable.
            It keeps to the space the text leaves free: above it on upright screens, beside it on wide ones. */}
        <div className={cn('pointer-events-none absolute top-[4.75rem] left-1/2 aspect-[497/675] h-[max(8rem,calc(38svh-5.25rem))] -translate-x-1/2 transition-[left,top,height,opacity] duration-700',
          chapter < N - 1 && cn('lg:top-1/2 lg:h-[min(70svh,52vw)] lg:-translate-y-1/2 landscape:max-lg:top-[56%] landscape:max-lg:h-[68svh] landscape:max-lg:-translate-y-1/2',
            chapter % 2 ? 'lg:left-[27%] landscape:max-lg:left-[22%]' : 'lg:left-[73%] landscape:max-lg:left-[78%]'),
          chapter === N - 1 && 'lg:h-[46svh]', status === 'ready' ? 'opacity-0' : 'opacity-100')}>
          {/* eslint-disable-next-line @next/next/no-img-element -- must show at once, without an image pipeline */}
          <img src="/models/heart-still.webp" alt={status === 'unsupported' ? 'Human heart' : ''} width={497} height={675} fetchPriority="high"
            className="gp-heart size-full object-contain drop-shadow-[0_30px_40px_rgba(0,0,0,0.35)]" style={{ animationDuration: `${(60 / (chapter === 2 ? rate : 68)).toFixed(2)}s` }} />
        </div>
        <nav aria-label="Story sections" className={cn('absolute top-1/2 right-4 z-10 hidden -translate-y-1/2 flex-col items-end gap-1 transition-colors lg:flex', dark ? 'text-card' : 'text-ink')}>
          {CHAPTERS.map((c, i) => (
            <button key={c.id} type="button" onClick={() => goTo(c.id)} aria-current={chapter === i ? 'step' : undefined} aria-label={c.name} className="group flex h-9 cursor-pointer items-center gap-2.5">
              <span className="translate-x-1 text-[10px] font-bold tracking-[0.2em] uppercase opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:opacity-100">{c.name}</span>
              <span className={cn('block h-[3px] rounded-full transition-all duration-500', chapter === i ? 'w-8 bg-red' : 'w-3.5 bg-current opacity-45')} />
            </button>
          ))}
        </nav>
      </div>

      <div className="pointer-events-none relative z-10 -mt-[100svh]">
        {/* welcome */}
        <Chapter id="welcome" width="max-w-[660px]" className="!pt-[40svh] pb-[5svh] landscape:max-lg:!pt-20 lg:items-center lg:!pt-24 lg:pb-0">
          <div ref={opening} className="text-card">
            <p className="text-xs font-bold tracking-[0.28em] text-mint uppercase">Heart monitoring for patients and care teams</p>
            <h1 className="mt-3 text-[clamp(2.4rem,min(4.9vw,8.6svh),4.6rem)] leading-[1] font-extrabold">Your heart is talking. <span className="text-beige">Guardian Pulse listens.</span></h1>
            <p className="mt-4 max-w-md text-base leading-relaxed text-beige/90 sm:text-lg">It follows your rhythm and vital signs, tells your care team when something is wrong, and brings help with one tap.</p>
            <div className="mt-4 h-8" aria-label="Monitor, detect, alert, respond"><FlipFadeText className="!justify-start" words={['MONITOR', 'DETECT', 'ALERT', 'RESPOND']} interval={2400} staggerDelay={0.05} textClassName="text-lg sm:text-2xl tracking-[0.32em] text-mint" /></div>
            <div className="pointer-events-auto mt-6 flex flex-wrap gap-3 max-sm:flex-col">
              <LiquidButton variant="beige" size="lg" onClick={onEnter}><LogIn className="size-5" />{enterLabel}</LiquidButton>
              <LiquidButton variant="outline" size="lg" onClick={() => goTo('listen')}><ArrowDown className="size-5" />See how it works</LiquidButton>
            </div>
          </div>
        </Chapter>

        {/* it listens */}
        <Chapter id="listen" side="right">
          <Board tone="frost-ink" kicker="It listens" title="Every beat is a signal">
            <p>A resting adult heart usually beats 60 to 100 times a minute. Guardian Pulse draws it live and keeps the history.</p>
            <EcgTrace state="live" bpm={68} dark className="!h-20" />
            <div>
              <p className="mb-2 text-xs font-bold tracking-widest text-beige uppercase">Tap a part of the heart</p>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                {PARTS.map((p, i) => <Chip key={p.id} on={part === i} onClick={() => setPart(i)}>{p.label}</Chip>)}
              </div>
              <div className="mt-3 min-h-[3.4rem]" aria-live="polite">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.p key={part} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22 }} className="text-sm text-card">{PARTS[part].text}</motion.p>
                </AnimatePresence>
              </div>
            </div>
            <p className="border-t border-beige/25 pt-3 text-[13px] text-beige">Also watched: {ALSO.join(' · ')}</p>
          </Board>
        </Chapter>

        {/* it warns */}
        <Chapter id="try">
          <Board tone="frost-beige" kicker="It warns" title="Change the heart rate">
            <p>Slide it and watch the heart, the trace and the status your care team sees.</p>
            <div className="flex items-end justify-between gap-3">
              <p className="font-display text-6xl leading-none font-extrabold tabular-nums">{rate}<span className="ml-1.5 font-sans text-base font-semibold text-muted">bpm</span></p>
              <span role="status" className={cn('rounded-full px-4 py-2 text-sm font-bold', verdict === 'critical' ? 'red-card' : verdict === 'warning' ? 'bg-[#8a6224] text-card' : 'green-card')}>
                {verdict === 'critical' ? 'Critical' : verdict === 'warning' ? 'Watch' : 'Normal'}
              </span>
            </div>
            <EcgTrace state="live" bpm={rate} className="!h-20" />
            <input type="range" min={35} max={180} value={rate} onChange={(e) => setRate(Number(e.target.value))} aria-label="Heart rate in beats per minute"
              className="h-11 w-full cursor-pointer accent-green" />
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              {PRESETS.map(([label, bpm]) => <Chip key={label} light on={rate === bpm} onClick={() => setRate(bpm)}>{label}</Chip>)}
            </div>
            <p className={cn('flex items-start gap-2.5 rounded-2xl p-3 text-sm font-semibold transition-colors', verdict === 'critical' ? 'bg-red/12 text-blood' : 'bg-card/70 text-ink')}>
              {verdict === 'critical' ? <Siren className="mt-0.5 size-4 shrink-0" /> : <ShieldCheck className="mt-0.5 size-4 shrink-0 text-green" />}
              {verdict === 'critical' ? 'Outside the limits: it stands out on the care team’s dashboard.' : 'Inside the limits. Your care team can set different limits for each person (here 50 to 130).'}
            </p>
          </Board>
        </Chapter>

        {/* heart attack */}
        <Chapter id="attack" side="right">
          <Board tone="frost-cream" kicker="Know the danger" title="How a heart attack happens">
            <div role="group" aria-label="Stage" className="grid grid-cols-3 gap-1 rounded-full bg-sand/45 p-1">
              {STAGES.map((s, i) => (
                <button key={s.label} type="button" aria-pressed={stage === i} onClick={() => setStage(i)}
                  className={cn('min-h-10 cursor-pointer rounded-full px-2 text-[13px] leading-tight font-bold transition-colors', stage === i ? (i === 2 ? 'red-card' : 'ink-card') : 'text-muted hover:text-ink')}>{s.label}</button>
              ))}
            </div>
            <Artery stage={stage} />
            <p className="min-h-[3.4rem] text-ink" aria-live="polite">{STAGES[stage].text}</p>
            <div>
              <p className="mb-1.5 text-xs font-bold tracking-widest text-red uppercase">Warning signs</p>
              <ul className="grid gap-x-4 gap-y-1 text-[13.5px] sm:grid-cols-2">{SIGNS.map((x) => <li key={x} className="flex gap-2"><i className="mt-[7px] size-1.5 shrink-0 rounded-full bg-red" />{x}</li>)}</ul>
            </div>
            <p className="text-[13px] text-muted"><b className="text-ink">Raises the risk:</b> {RISKS.join(' · ')}</p>
            <LiquidButton variant="destructive" className="w-full !bg-red" textColor="#fbf5ea" fillColor="#7f1713" activeTextColor="#fbf5ea" onClick={() => window.location.assign('tel:112')}><Phone className="size-4" />Think it’s happening? Call 112</LiquidButton>
            <p className="text-center text-[11.5px] text-muted">Guardian Pulse does not diagnose a heart attack. Call for help first.</p>
          </Board>
        </Chapter>

        {/* it brings help */}
        <Chapter id="sos">
          <Board tone="frost-red" kicker="It brings help" title="One tap, help on the way">
            <SosSteps />
          </Board>
        </Chapter>

        {/* begin */}
        <Chapter id="begin" side="center" width="max-w-5xl" className="!items-end !pb-[7svh]">
          <div className="text-center text-ink">
            <h2 className="text-[clamp(2.2rem,5.6vw,4.6rem)] leading-[0.98] font-extrabold">Stay close to <span className="text-green">every beat.</span></h2>
            <p className="mx-auto mt-3 max-w-lg text-muted">Choose how you use Guardian Pulse.</p>
            <div className="pointer-events-auto mt-5 flex flex-wrap justify-center gap-3 max-sm:mx-auto max-sm:max-w-xs max-sm:flex-col">
              <LiquidButton variant="solid" size="lg" onClick={onEnter}><LogIn className="size-5" />{enterLabel}</LiquidButton>
              <LiquidButton size="lg" onClick={() => goTo('panels')}><LayoutGrid className="size-5" />See the panels</LiquidButton>
            </div>
          </div>
        </Chapter>
      </div>
    </section>
  )
}

/**
 * One screen of the story; its middle is the point the heart settles on.
 * On phones a board starts below the heart and slides up over it as you read on.
 */
function Chapter({ id, side = 'left', width = 'max-w-[500px]', className, children }: { id: string; side?: 'left' | 'right' | 'center'; width?: string; className?: string; children: ReactNode }) {
  return (
    <div id={id} data-chapter className={cn('flex min-h-[100svh] items-end px-4 pt-[46svh] pb-6 sm:px-8 lg:items-center lg:px-[6vw] lg:pt-24 lg:pb-10',
      side === 'right' ? 'justify-center landscape:max-lg:items-center landscape:max-lg:justify-end landscape:max-lg:pt-20 lg:justify-end lg:pr-[7vw]' : side === 'center' ? 'justify-center' : 'justify-center landscape:max-lg:items-center landscape:max-lg:justify-start landscape:max-lg:pt-20 lg:justify-start', className)}>
      <div className={cn('w-full', width, side !== 'center' && 'landscape:max-lg:max-w-[min(460px,52vw)]')}>{children}</div>
    </div>
  )
}

/** A board that slides in as it arrives and out as it leaves. */
function Board({ tone, kicker, title, children }: { tone: string; kicker: string; title: string; children: ReactNode }) {
  const accent = tone === 'frost-ink' ? 'text-mint' : tone === 'frost-red' ? 'text-card' : tone === 'frost-beige' ? 'text-[#0d4529]' : 'text-blood'
  return (
    <motion.article initial={{ opacity: 0, y: 70, scale: 0.96 }} whileInView={{ opacity: 1, y: 0, scale: 1 }} viewport={{ amount: 0.15 }}
      transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
      className={cn('frost pointer-events-auto space-y-3.5 rounded-[28px] p-5 text-sm leading-relaxed sm:p-7', tone)}>
      <header>
        <p className={cn('text-xs font-bold tracking-[0.28em] uppercase', accent)}>{kicker}</p>
        <h2 className="mt-1.5 text-[clamp(1.7rem,2.9vw,2.5rem)] leading-[1.04] font-extrabold">{title}</h2>
      </header>
      {children}
    </motion.article>
  )
}

function Chip({ on, light, onClick, children }: { on: boolean; light?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cn('min-h-10 cursor-pointer rounded-full border px-4 text-[13px] font-bold transition-colors',
        on ? (light ? 'ink-card border-transparent' : 'border-transparent bg-beige text-night') : light ? 'border-ink/25 text-ink hover:bg-ink/10' : 'border-beige/35 text-card hover:bg-card/10')}>
      {children}
    </button>
  )
}

/** The four things that follow an SOS, lighting up in order when asked. */
function SosSteps() {
  const [step, setStep] = useState(-1)
  const running = step >= 0 && step < SOS.length - 1
  useEffect(() => {
    if (!running) return
    const t = setTimeout(() => setStep((s) => s + 1), 1100)
    return () => clearTimeout(t)
  }, [running, step])
  return (<>
    <ol className="space-y-2">
      {SOS.map((s, i) => {
        const lit = step < 0 || i <= step
        return (
          <li key={s.t} className={cn('flex items-center gap-3 rounded-2xl p-2.5 transition-all duration-500', lit ? 'bg-card/90 text-ink' : 'bg-card/10 opacity-60', step === i && 'scale-[1.03] shadow-xl')}>
            <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl', lit ? 'red-card' : 'border border-card/40')}><s.icon className="size-5" /></span>
            <span><b className="block text-[14.5px]">{s.t}</b><span className="text-[13px] opacity-75">{s.d}</span></span>
          </li>
        )
      })}
    </ol>
    <LiquidButton variant="beige" className="w-full" disabled={running} onClick={() => setStep(0)}>
      {step < 0 ? <><Play className="size-4" />Follow an SOS</> : running ? <><Activity className="size-4" />Help is being reached</> : <><Play className="size-4" />Play it again</>}
    </LiquidButton>
    <p className="text-center text-[11.5px] opacity-85">In a medical emergency also call 112.</p>
  </>)
}

/** Cross-section of a coronary artery: it narrows with plaque, then a clot closes what is left. */
function Artery({ stage }: { stage: number }) {
  const plaque = [0.06, 0.66, 1][stage]
  const blocked = stage === 2
  return (
    <svg viewBox="0 0 520 108" className="w-full" role="img" aria-label={STAGES[stage].text}>
      <rect x="4" y="8" width="512" height="92" rx="46" fill="#7f1713" />
      <rect x="14" y="22" width="492" height="64" rx="32" fill="#3b0b09" />
      <g key={stage}>
        {Array.from({ length: 16 }, (_, k) => (
          <ellipse key={k} cx="-20" cy={blocked ? 36 + ((k * 23) % 36) : stage === 1 ? 49 + (k % 3) * 5 : 36 + ((k * 23) % 36)} rx="11" ry="7" fill="#e0524a">
            <animate attributeName="cx" values={blocked ? '24;218' : '24;496'} dur={`${(stage === 1 ? 3.4 : 2.6) + (k % 4) * 0.25}s`} begin={`-${(k * 0.37).toFixed(2)}s`} repeatCount="indefinite" />
          </ellipse>
        ))}
      </g>
      {([['M170 22 C220 22 232 60 268 60 C304 60 318 22 368 22 Z', '#e9c477', '50% 22px'], ['M180 86 C230 86 240 56 268 56 C296 56 314 86 360 86 Z', '#d9a95c', '50% 86px']] as const).map(([d, fill, origin]) => (
        <path key={d} d={d} fill={fill} style={{ transform: `scaleY(${plaque})`, transformOrigin: origin, transition: 'transform 1.1s cubic-bezier(0.22,1,0.36,1)' }} />
      ))}
      <g style={{ transform: `scale(${blocked ? 1 : 0})`, transformOrigin: '270px 58px', transition: 'transform 0.7s 0.5s cubic-bezier(0.34,1.56,0.64,1)' }}>
        <circle cx="262" cy="57" r="14" fill="#1a0806" /><circle cx="278" cy="62" r="10" fill="#24100d" /><circle cx="270" cy="48" r="8" fill="#150705" />
      </g>
    </svg>
  )
}
