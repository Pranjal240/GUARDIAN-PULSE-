'use client'

// Opens Guardian AI from anywhere in a panel. The panel itself is downloaded on first use.
import { Sparkles } from 'lucide-react'
import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'
import { cn } from '@/lib/cn'
import type { Patient } from '@/lib/data'
import type { Area } from '@/lib/roles'

const Panel = dynamic(() => import('./panel'))
const OPEN = 'gp-assistant'

/** Opens the assistant, asking `question` straight away when one is given. */
export const openAssistant = (question?: string) => window.dispatchEvent(new CustomEvent(OPEN, { detail: question }))

const ORB = 'bg-[conic-gradient(from_210deg,#17613c,#5fd697,#d9c19a,#bf2e28,#17613c)]'

/** Header button, for screens without the floating one. */
export function AssistantButton({ className }: { className?: string }) {
  return (
    <button type="button" onClick={() => openAssistant()} aria-label="Open Guardian AI" className={cn('grid size-12 shrink-0 cursor-pointer place-items-center rounded-full p-[3px] transition-transform active:scale-95', ORB, className)}>
      <span className="grid size-full place-items-center rounded-full bg-night"><Sparkles className="size-[18px] text-mint" /></span>
    </button>
  )
}

export default function GuardianAI({ area, me }: { area: Area; me: Patient }) {
  const [open, setOpen] = useState(false)
  // once opened it stays mounted, so the conversation is still there next time
  const [loaded, setLoaded] = useState(false)
  const [asked, setAsked] = useState<{ text: string; n: number }>()
  useEffect(() => {
    const show = (e: Event) => {
      const text = (e as CustomEvent<string | undefined>).detail
      setLoaded(true)
      setOpen(true)
      if (text) setAsked((a) => ({ text, n: (a?.n ?? 0) + 1 }))
    }
    window.addEventListener(OPEN, show)
    return () => window.removeEventListener(OPEN, show)
  }, [])
  return (<>
    {!open && (
      <button type="button" onClick={() => openAssistant()} className="group fixed right-5 bottom-5 z-40 hidden cursor-pointer items-center gap-2.5 rounded-full bg-night py-2 pr-5 pl-2 text-sm font-bold text-card shadow-[0_18px_40px_-14px_rgba(20,12,5,0.7)] transition-transform hover:-translate-y-0.5 lg:flex">
        <span className={cn('grid size-10 place-items-center rounded-full p-[3px] transition-transform duration-700 group-hover:rotate-180', ORB)}><span className="size-full rounded-full bg-night/70" /></span>
        Ask Guardian AI
      </button>
    )}
    {loaded && <Panel area={area} me={me} open={open} asked={asked} onClose={() => setOpen(false)} />}
  </>)
}
