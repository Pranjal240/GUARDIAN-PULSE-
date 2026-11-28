'use client'

// Bottom tab bar for phones and tablets: four places plus "More", which opens the rest in a sheet.
import { Ellipsis, X } from 'lucide-react'
import { useRef } from 'react'
import type { DockItem } from '@/components/ui/glass-dock'
import { cn } from '@/lib/cn'

function Count({ n }: { n?: number }) {
  if (!n) return null
  return <span className="absolute -top-1 -right-2 grid min-w-4 place-items-center rounded-full bg-red px-1 font-mono text-[10px] leading-4 font-bold text-white">{n > 99 ? '99+' : n}</span>
}

export default function MobileNav({ tabs, more, className }: { tabs: DockItem[]; more: DockItem[]; className?: string }) {
  const sheet = useRef<HTMLDialogElement>(null)
  const close = () => sheet.current?.close()
  const all: DockItem[] = [...tabs, {
    title: 'More', icon: Ellipsis, active: more.some((m) => m.active), badge: more.reduce((n, m) => n + (m.badge ?? 0), 0),
    onClick: () => sheet.current?.showModal(),
  }]
  return (<>
    <nav aria-label="Quick navigation" className={cn('fixed inset-x-0 bottom-0 z-40 rounded-t-[22px] border-t border-beige/25 bg-night/85 backdrop-blur-xl backdrop-saturate-150 px-1.5 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] shadow-2xl', className)}>
      <ul className="mx-auto grid max-w-lg auto-cols-fr grid-flow-col">
        {all.map((item) => (
          <li key={item.title}>
            <button type="button" onClick={item.onClick} aria-current={item.active ? 'page' : undefined} aria-label={item.badge ? `${item.title}, ${item.badge} waiting` : item.title}
              className="flex min-h-14 w-full cursor-pointer flex-col items-center justify-center gap-1 transition-transform active:scale-95">
              <span className={cn('relative grid h-8 w-14 place-items-center rounded-full transition-colors', item.danger ? 'bg-red text-white shadow-[0_0_18px_rgba(191,46,40,0.65)]' : item.active ? 'bg-beige text-night' : 'text-beige/90')}>
                <item.icon className="size-5" /><Count n={item.badge} />
              </span>
              <span className={cn('text-[11px] leading-none font-semibold', item.active || item.danger ? 'text-card' : 'text-beige/90')}>{item.title}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>

    <dialog ref={sheet} aria-label="More" onClick={(e) => { if (e.target === e.currentTarget) close() }}
      className="sheet mx-auto mt-auto mb-0 w-full max-w-lg rounded-t-[28px] bg-card p-0 text-ink backdrop:bg-night/60">
      <div className="px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between">
          <h2 className="px-1 text-lg font-bold">More</h2>
          <button type="button" aria-label="Close" onClick={close} className="grid size-11 cursor-pointer place-items-center rounded-full bg-paper/70"><X className="size-5" /></button>
        </div>
        <ul className="mt-3 grid grid-cols-3 gap-2.5">
          {more.map((item) => (
            <li key={item.title}>
              <button type="button" onClick={() => { close(); item.onClick() }} aria-current={item.active ? 'page' : undefined}
                className={cn('flex h-24 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl px-2 text-center text-xs leading-tight font-semibold transition-transform active:scale-95', item.active ? 'ink-card' : 'bg-paper/70')}>
                <span className="relative"><item.icon className="size-6" /><Count n={item.badge} /></span>{item.title}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  </>)
}
