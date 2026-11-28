'use client'

// Lets an account that may open several panels (admin, doctor, patient) move between them.
import { useRouter } from 'next/navigation'
import { cn } from '@/lib/cn'
import { AREA_HOME, areasFor, type Area, type Role } from '@/lib/roles'

export const AREA_LABEL: Record<Area, string> = { admin: 'Admin', doctor: 'Doctor', patient: 'Patient' }

export default function PanelSwitch({ role, current, className }: { role: Role; current: Area; className?: string }) {
  const router = useRouter()
  const areas = areasFor(role)
  if (areas.length < 2) return null
  return (
    <div role="group" aria-label="Switch panel" className={cn('grid auto-cols-fr grid-flow-col gap-1 rounded-full bg-paper/70 p-1', className)}>
      {areas.map((a) => (
        <button key={a} type="button" aria-pressed={a === current} onClick={() => a !== current && router.push(AREA_HOME[a])} onPointerEnter={() => router.prefetch(AREA_HOME[a])}
          className={cn('min-h-9 cursor-pointer rounded-full px-3 text-xs font-bold transition-colors', a === current ? 'ink-card' : 'text-muted hover:bg-card hover:text-ink')}>
          {AREA_LABEL[a]}
        </button>
      ))}
    </div>
  )
}
