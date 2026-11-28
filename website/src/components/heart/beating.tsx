'use client'

// The 3D heart on its own, quietly beating and turning. It loads only where it is actually shown.
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import { contraction, rhythm } from '@/lib/ecg'
import { frameSeconds } from '@/lib/frame'
import { createHeart, type Heart } from './engine'

export default function BeatingHeart({ className, bpm = 64 }: { className?: string; bpm?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const el = canvas.current!
    if (!el.offsetParent) return // hidden at this screen size: do not download the model
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let heart: Heart | null = null, alive = true, frame = 0, last = performance.now(), time = 0
    const clock = rhythm()
    const open = () => createHeart(el).then((h) => {
      if (!alive) return h?.destroy()
      heart = h
      setReady(!!h)
    }).catch((e) => console.error('heart:', e))
    const lost = (e: Event) => { e.preventDefault(); heart = null; setReady(false) }
    el.addEventListener('webglcontextlost', lost)
    el.addEventListener('webglcontextrestored', open)
    open()
    const size = new ResizeObserver(() => heart?.resize())
    size.observe(el)
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop)
      const dt = frameSeconds(now, last)
      last = now
      if (!heart) return
      if (!still) { time += dt; clock.advance(dt, bpm) }
      const squeeze = still ? { atria: 0, ventricles: 0 } : contraction(clock.t)
      heart.draw({
        spin: -0.3 + Math.sin(time * 0.3) * 0.28, el: 0.06, size: 0.9, ox: 0, oy: -0.04, time, ...squeeze,
        assemble: 1, toLine: 0, toLogo: 0, xray: 0, arteries: 0, attack: 0, focus: -1, focusAmount: 0,
      })
    }
    frame = requestAnimationFrame(loop)
    return () => {
      alive = false
      cancelAnimationFrame(frame)
      size.disconnect()
      el.removeEventListener('webglcontextlost', lost)
      el.removeEventListener('webglcontextrestored', open)
      heart?.destroy()
    }
  }, [bpm])

  return <canvas ref={canvas} role="img" aria-label="Three-dimensional beating human heart" className={cn('transition-opacity duration-1000', ready ? 'opacity-100' : 'opacity-0', className)} />
}
