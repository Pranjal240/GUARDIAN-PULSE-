'use client'

// Opens Guardian AI from anywhere in a panel. The panel itself is downloaded on first use.
import { AudioLines } from 'lucide-react'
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

/** The header button that opens the assistant. */
export function AssistantButton({ className }: { className?: string }) {
  return (
    <button type="button" onClick={() => openAssistant()} aria-label="Open Guardian AI" className={cn('grid size-12 shrink-0 cursor-pointer place-items-center rounded-full p-[3px] transition-transform active:scale-95', ORB, className)}>
      <span className="grid size-full place-items-center rounded-full bg-night"><AudioLines className="size-[18px] text-mint" /></span>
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
  // fetched shortly after the page settles, so the first opening is immediate
  useEffect(() => { const t = setTimeout(() => import('./panel'), 1200); return () => clearTimeout(t) }, [])
  return loaded ? <Panel area={area} me={me} open={open} asked={asked} onClose={() => setOpen(false)} /> : null
}
