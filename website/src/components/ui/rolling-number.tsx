'use client'

import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/cn'

/**
 * Smoothly steps from the previous displayed number to the next value (increase or decrease)
 * without unmounting or playing a refresh fade/jump animation.
 */
export function RollingNumber({
  value,
  decimals = 0,
  fallback = 'No data',
  durationMs = 520,
  className,
}: {
  value: number | null | undefined
  decimals?: number
  fallback?: string
  durationMs?: number
  className?: string
}) {
  const [shown, setShown] = useState<number | null>(() => (value == null ? null : value))
  const [dir, setDir] = useState<'up' | 'down' | 'idle'>('idle')
  const shownRef = useRef<number | null>(value ?? null)

  useEffect(() => {
    let frame = 0

    if (value == null || !Number.isFinite(value)) {
      shownRef.current = null
      frame = requestAnimationFrame(() => {
        setShown(null)
        setDir('idle')
      })
      return () => cancelAnimationFrame(frame)
    }

    const from = shownRef.current
    if (from == null || Math.abs(value - from) < 1e-6) {
      shownRef.current = value
      frame = requestAnimationFrame(() => setShown(value))
      return () => cancelAnimationFrame(frame)
    }

    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      shownRef.current = value
      frame = requestAnimationFrame(() => {
        setShown(value)
        setDir('idle')
      })
      return () => cancelAnimationFrame(frame)
    }

    const direction = value > from ? 'up' : 'down'
    const start = performance.now()

    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / durationMs)
      const eased = 1 - (1 - p) ** 3
      const next = from + (value - from) * eased
      const factor = 10 ** decimals
      const rounded = Math.round(next * factor) / factor
      shownRef.current = rounded
      setShown(rounded)
      setDir(p < 1 ? direction : 'idle')
      if (p < 1) {
        frame = requestAnimationFrame(tick)
      } else {
        shownRef.current = value
        setShown(value)
      }
    }

    frame = requestAnimationFrame(tick)
    const settle = setTimeout(() => setDir('idle'), durationMs + 550)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(settle)
    }
  }, [value, decimals, durationMs])

  if (shown == null) return <span className={className}>{fallback}</span>

  const formatted = decimals > 0 ? shown.toFixed(decimals) : String(Math.round(shown))
  return (
    <span
      className={cn(
        'inline-flex items-baseline tabular-nums transition-colors duration-500',
        dir === 'up' && 'text-bronze',
        dir === 'down' && 'text-green',
        className,
      )}
    >
      {formatted}
    </span>
  )
}
