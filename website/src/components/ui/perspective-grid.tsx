'use client'

// The themed perspective grid. One painted layer plus a soft light that follows the pointer by moving
// only itself, so it costs next to nothing behind busy panels.
import { useEffect, useRef } from 'react'
import { cn } from '@/lib/cn'

export function PerspectiveGrid({ className, gridSize = 40, showOverlay = true, fadeRadius = 80 }: {
  className?: string; gridSize?: number; showOverlay?: boolean; fadeRadius?: number
}) {
  const root = useRef<HTMLDivElement>(null)
  const light = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) return
    let frame = 0
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const el = light.current, box = root.current?.getBoundingClientRect()
        if (!el || !box) return
        el.style.transform = `translate3d(${e.clientX - box.left}px, ${e.clientY - box.top}px, 0)`
        el.style.opacity = '1'
      })
    }
    window.addEventListener('pointermove', move, { passive: true })
    return () => { window.removeEventListener('pointermove', move); cancelAnimationFrame(frame) }
  }, [])

  const line = 'rgba(125,93,47,0.18)'
  return (
    <div ref={root} className={cn('relative size-full overflow-hidden bg-paper', className)} style={{ perspective: '2000px' }}>
      <div className="absolute top-1/2 left-1/2 aspect-square w-[80rem]" style={{
        transform: 'translate(-50%, -50%) rotateX(30deg) rotateY(-5deg) rotateZ(20deg) scale(2)',
        backgroundImage: `linear-gradient(${line} 1px, transparent 1px), linear-gradient(90deg, ${line} 1px, transparent 1px)`,
        backgroundSize: `${80 / gridSize}rem ${80 / gridSize}rem`,
      }} />
      <div ref={light} className="pointer-events-none absolute top-0 left-0 -mt-48 -ml-48 size-96 rounded-full opacity-0 transition-opacity duration-500 will-change-transform"
        style={{ background: 'radial-gradient(circle, rgba(23,97,60,0.17), transparent 65%)' }} />
      {showOverlay && <div className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(circle, transparent 25%, #e6d8bf ${fadeRadius}%)` }} />}
    </div>
  )
}

export default PerspectiveGrid
