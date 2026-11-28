'use client'

import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { useAuth } from '@clerk/nextjs'
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Activity, HeartPulse, LogIn, Phone, ShieldCheck, Stethoscope, UserRound } from 'lucide-react'
import HeartStory from '@/components/heart/story'
import { EASE } from '@/components/ui/glass'
import GlassDock from '@/components/ui/glass-dock'
import LiquidButton from '@/components/ui/liquid-button'
import PerspectiveGrid from '@/components/ui/perspective-grid'
import StatsCounter from '@/components/ui/stats-counter'
import { cn } from '@/lib/cn'
import { useSmoothScroll } from '@/lib/smooth-scroll'

const rise = { initial: { opacity: 0, y: 44, scale: 0.97 }, whileInView: { opacity: 1, y: 0, scale: 1 }, viewport: { once: true, margin: '-60px' }, transition: { duration: 0.75, ease: EASE } }

export default function Landing() {
  const router = useRouter()
  const { isSignedIn } = useAuth()
  const go = useSmoothScroll()
  const enter = () => router.push(isSignedIn ? '/start' : '/sign-in')
  const enterLabel = isSignedIn ? 'Open my panel' : 'Sign in'

  return (
    <div className="relative overflow-x-clip">
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 px-3 pt-3 sm:px-6">
        <div className="pointer-events-auto mx-auto flex max-w-6xl items-center gap-3 frost frost-cream rounded-full py-2 pr-2 pl-2.5">
          <Image src="/logo/mark.png" alt="" width={38} height={38} className="rounded-full" priority />
          <span className="font-display text-base font-extrabold tracking-tight sm:text-lg">Guardian <span className="text-green">Pulse</span></span>
          <nav className="ml-auto hidden items-center gap-1 md:flex">
            <LiquidButton variant="ghost" size="sm" onClick={() => go('listen')}>How it works</LiquidButton>
            <LiquidButton variant="ghost" size="sm" onClick={() => go('attack')}>Heart attack</LiquidButton>
            <LiquidButton variant="ghost" size="sm" onClick={() => go('panels')}>Panels</LiquidButton>
          </nav>
          <LiquidButton variant="solid" size="sm" className="ml-auto md:ml-2" onClick={enter}><LogIn className="size-4" />{enterLabel}</LiquidButton>
        </div>
      </header>

      <HeartStory signedIn={!!isSignedIn} onEnter={enter} goTo={go} />

      <div className="relative isolate pb-28">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10"><PerspectiveGrid className="h-full" gridSize={40} fadeRadius={90} /><div className="aurora absolute inset-0" /></div>

        <section aria-label="At a glance" className="relative isolate mx-auto grid pt-20 max-w-6xl grid-cols-2 gap-4 px-4 md:grid-cols-4">
          <div aria-hidden="true" className="glow-bed pointer-events-none absolute inset-x-0 -bottom-16 top-4 -z-10" />
          {[
            { v: 12, l: 'vital signals tracked', c: 'frost-cream' },
            { v: 5, l: 'condition types flagged', c: 'frost-ink' },
            { v: 5, s: 's', l: 'between live updates', c: 'frost-beige' },
            { v: 1, l: 'tap to send an SOS', c: 'frost-red' },
          ].map((s) => (
            <motion.div key={s.l} {...rise} className={cn('frost rounded-[24px] p-5 sm:p-6', s.c)}>
              <div className="font-display text-5xl font-extrabold sm:text-6xl"><StatsCounter value={s.v} suffix={s.s} /></div>
              <p className="mt-2 text-sm font-semibold opacity-80">{s.l}</p>
            </motion.div>
          ))}
        </section>

        <section id="panels" className="mx-auto max-w-6xl scroll-mt-24 px-4 pt-24">
          <motion.h2 {...rise} className="text-4xl leading-[1.02] font-extrabold sm:text-6xl">One platform, <span className="text-green">three panels.</span></motion.h2>
          <div className="relative isolate mt-10 grid gap-4 md:grid-cols-3">
            <div aria-hidden="true" className="glow-bed pointer-events-none absolute -inset-x-6 -inset-y-10 -z-10" />
            {[
              { icon: UserRound, t: 'Patient', c: 'frost-beige', b: 'solid' as const, d: ['Your vitals and heart rhythm', 'SOS and support in one tap', 'Medication from your care team'] },
              { icon: Stethoscope, t: 'Doctor', c: 'frost-green', b: 'beige' as const, d: ['Only your assigned patients', 'Live readings and alert history', 'Clinical notes and prescriptions'] },
              { icon: ShieldCheck, t: 'Administrator', c: 'frost-ink', b: 'beige' as const, d: ['Monitoring switches for everyone', 'Access approvals and doctor assignment', 'Analytics and a full activity record'] },
            ].map((p, i) => (
              <motion.article key={p.t} {...rise} transition={{ ...rise.transition, delay: i * 0.1 }} whileHover={{ y: -8 }} className={cn('frost flex flex-col rounded-[28px] p-6 sm:p-7', p.c)}>
                <p.icon className="size-9" />
                <h3 className="mt-5 text-3xl font-bold">{p.t}</h3>
                <ul className="mt-4 mb-7 space-y-3 text-[15px]">
                  {p.d.map((line) => <li key={line} className="flex gap-3"><i className="mt-2 size-1.5 shrink-0 rounded-full bg-current" /><span className="opacity-90">{line}</span></li>)}
                </ul>
                <LiquidButton variant={p.b} className="mt-auto" onClick={() => (isSignedIn ? enter() : router.push(`/sign-in?as=${p.t === 'Administrator' ? 'admin' : p.t.toLowerCase()}`))}>{isSignedIn ? 'Open my panel' : `Sign in as ${p.t.toLowerCase()}`}</LiquidButton>
              </motion.article>
            ))}
          </div>
        </section>

        <footer className="mx-auto mt-24 max-w-6xl px-4">
          <motion.div {...rise} className="swirl rounded-[32px] px-6 py-14 text-center sm:py-20">
            <Image src="/logo/mark.png" alt="Guardian Pulse" width={72} height={72} className="mx-auto rounded-full" />
            <h2 className="mx-auto mt-6 max-w-2xl text-4xl leading-[1.02] font-extrabold sm:text-6xl">Stay close to the people you care for.</h2>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <LiquidButton variant="beige" size="lg" onClick={enter}><HeartPulse className="size-5" />{enterLabel}</LiquidButton>
              <LiquidButton variant="outline" size="lg" onClick={() => go('welcome')}>Back to the top</LiquidButton>
            </div>
            <p className="mt-8 text-xs text-beige">Guardian Pulse is not a diagnostic device. In a medical emergency call your local emergency number (112 in India).</p>
          </motion.div>
          <p className="py-6 text-center text-xs text-muted">© {new Date().getFullYear()} Guardian Pulse · Heart model: <a className="underline underline-offset-2" href="https://github.com/hubmapconsortium/ccf-releases" target="_blank" rel="noreferrer">HuBMAP</a>, CC BY 4.0 (vessels added)</p>
        </footer>
      </div>

      {/* the story fills the screen, so the dock keeps to the sections below it */}
      <BelowStory>
        <GlassDock items={[
          { title: 'Back to the top', icon: HeartPulse, onClick: () => go('welcome') },
          { title: 'Heart attack signs', icon: Activity, onClick: () => go('attack') },
          { title: 'Panels', icon: Stethoscope, onClick: () => go('panels') },
          { title: 'Emergency 112', icon: Phone, onClick: () => window.location.assign('tel:112') },
          { title: enterLabel, icon: LogIn, onClick: enter, active: true },
        ]} />
      </BelowStory>
    </div>
  )
}

/** Shows its children once the visitor has scrolled past the story. */
function BelowStory({ children }: { children: React.ReactNode }) {
  const [past, setPast] = useState(false)
  useEffect(() => {
    const story = document.getElementById('story')
    if (!story) return
    const check = () => setPast(story.getBoundingClientRect().bottom < window.innerHeight * 0.6)
    check()
    window.addEventListener('scroll', check, { passive: true })
    return () => window.removeEventListener('scroll', check)
  }, [])
  return <AnimatePresence>{past && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>{children}</motion.div>}</AnimatePresence>
}
