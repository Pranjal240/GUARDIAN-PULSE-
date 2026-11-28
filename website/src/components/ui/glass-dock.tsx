'use client'

// The glass dock from the reference: lifting icons and a tooltip that slides between them.
import { useEffect, useState, type ComponentType } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { cn } from '@/lib/cn'

export interface DockItem {
  title: string
  icon: ComponentType<{ className?: string }>
  onClick: () => void
  active?: boolean
  badge?: number
  danger?: boolean
}

export function GlassDock({ items, className }: { items: DockItem[]; className?: string }) {
  const [hover, setHover] = useState<{ index: number; x: number } | null>(null)
  const [direction, setDirection] = useState(0)
  const [away, setAway] = useState(false)

  // gets out of the way while reading downwards, returns on the way up or at the end of the page
  useEffect(() => {
    let last = window.scrollY
    const scroll = () => {
      const y = window.scrollY
      if (Math.abs(y - last) < 12) return
      setAway(y > last && y > 120 && y + window.innerHeight < document.body.scrollHeight - 80)
      last = y
    }
    window.addEventListener('scroll', scroll, { passive: true })
    return () => window.removeEventListener('scroll', scroll)
  }, [])

  const show = (index: number, el: HTMLElement) => {
    if (hover && index !== hover.index) setDirection(index > hover.index ? 1 : -1)
    setHover({ index, x: el.offsetLeft + el.offsetWidth / 2 })
  }
  const hide = () => { setHover(null); setDirection(0) }

  return (
    <nav aria-label="Quick access" className={cn('fixed bottom-3 left-1/2 z-40 w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 transition-transform duration-300 focus-within:translate-y-0 sm:bottom-5', away && 'translate-y-[160%]', className)}>
      <div onPointerLeave={hide} className="relative flex items-center justify-center gap-0.5 rounded-2xl border border-beige/25 bg-night/95 px-1.5 py-2 shadow-2xl sm:gap-3 sm:px-5 sm:py-3">
        <AnimatePresence>
          {hover && items[hover.index] && (
            <motion.div initial={{ opacity: 0, scale: 0.92, y: 4, x: hover.x }} animate={{ opacity: 1, scale: 1, y: -50, x: hover.x }}
              exit={{ opacity: 0, scale: 0.92, y: 4 }} transition={{ type: 'spring', stiffness: 160, damping: 20 }}
              className="pointer-events-none absolute top-0 left-0 z-30 hidden sm:block">
              <div className="-translate-x-1/2 overflow-hidden rounded-lg border border-beige/40 bg-card px-4 py-1.5 text-ink shadow-lg">
                <AnimatePresence mode="popLayout" custom={direction} initial={false}>
                  <motion.span key={items[hover.index].title} initial={{ x: direction * 30, opacity: 0, filter: 'blur(6px)' }}
                    animate={{ x: 0, opacity: 1, filter: 'blur(0px)' }} exit={{ x: direction * -30, opacity: 0, filter: 'blur(6px)' }}
                    transition={{ duration: 0.25, ease: 'easeOut' }} className="block text-[13px] font-semibold whitespace-nowrap">
                    {items[hover.index].title}
                  </motion.span>
                </AnimatePresence>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {items.map((item, index) => (
          <button key={item.title} type="button" aria-label={item.badge ? `${item.title}, ${item.badge} waiting` : item.title}
            aria-current={item.active ? 'page' : undefined} onClick={item.onClick}
            onPointerEnter={(e) => show(index, e.currentTarget)} onFocus={(e) => show(index, e.currentTarget)} onBlur={hide}
            className="relative grid size-10 cursor-pointer place-items-center rounded-xl">
            <motion.span whileTap={{ scale: 0.9 }} animate={{ scale: hover?.index === index ? 1.15 : 1, y: hover?.index === index ? -4 : 0 }}
              transition={{ type: 'spring', stiffness: 300, damping: 22 }}
              className={cn('grid size-10 place-items-center rounded-xl transition-colors',
                item.danger ? 'bg-red text-card shadow-[0_0_20px_rgba(191,46,40,0.6)]'
                  : item.active ? 'bg-beige text-night' : hover?.index === index ? 'text-card' : 'text-beige/70')}>
              <item.icon className="size-[20px]" />
            </motion.span>
            {!!item.badge && (
              <span className="absolute -top-0.5 -right-0.5 grid min-w-4 place-items-center rounded-full bg-red px-1 font-mono text-[10px] font-bold text-white">
                {item.badge > 99 ? '99+' : item.badge}
              </span>
            )}
          </button>
        ))}
      </div>
    </nav>
  )
}

export default GlassDock
