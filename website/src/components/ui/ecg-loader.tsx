import Image from 'next/image'
import { cn } from '@/lib/cn'
import KineticTextLoader from './kinetic-loader'

// two heartbeats across the strip
export const BEAT_PATH = 'M0 60H70l10-8 10 8h18l8 14 14-62 14 74 10-26h16c8-18 20-18 28 0H270l10-8 10 8h18l8 14 14-62 14 74 10-26h16c8-18 20-18 28 0H520'

export function Pulse({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 520 100" preserveAspectRatio="none" className={cn('h-16 w-full', className)} aria-hidden="true">
      <path d={BEAT_PATH} fill="none" stroke="rgba(212,184,150,0.14)" strokeWidth="2" />
      <path d={BEAT_PATH} pathLength={1} fill="none" stroke="#4caf78" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"
        className="gp-trace" style={{ filter: 'drop-shadow(0 0 6px #4caf78)' }} />
    </svg>
  )
}

/** Full-screen heartbeat: used while a page or session is opening. */
export function EcgLoader({ note }: { note?: string }) {
  return (
    <div role="status" aria-label={note ?? 'Loading'} className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-6 bg-night px-6">
      <div className="aurora pointer-events-none absolute inset-0" />
      <div className="relative grid size-28 place-items-center">
        <span className="gp-ripple absolute inset-3 rounded-full border border-red/60" />
        <span className="gp-ripple absolute inset-3 rounded-full border border-beige/40" style={{ animationDelay: '0.6s' }} />
        <span className="gp-beat grid size-20 place-items-center overflow-hidden rounded-full bg-[#f4eee2] shadow-[0_0_40px_rgba(212,184,150,0.35)]">
          <Image src="/logo/mark.png" alt="" width={72} height={72} priority className="object-contain p-1" />
        </span>
      </div>
      <Pulse className="relative max-w-md" />
      <div className="relative -mt-4 scale-50"><KineticTextLoader /></div>
      {note && <p className="relative -mt-8 text-sm text-muted">{note}</p>}
    </div>
  )
}

/** Inline wait: used while a panel's data arrives or a view is moving. */
export function Loading({ className }: { className?: string }) {
  return (
    <div role="status" aria-label="Loading" className={cn('flex min-h-40 items-center justify-center overflow-hidden', className)}>
      <div className="scale-[0.55]"><KineticTextLoader /></div>
    </div>
  )
}
