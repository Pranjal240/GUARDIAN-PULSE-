'use client'

import Lenis from 'lenis'
import { useCallback, useEffect, useRef } from 'react'
import 'lenis/dist/lenis.css'

/**
 * Inertial page scrolling for the landing page (touch keeps the device's own momentum).
 * Returns a smooth "scroll to this section".
 */
export function useSmoothScroll() {
  const lenis = useRef<Lenis | null>(null)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const instance = new Lenis({ autoRaf: true, lerp: 0.085, wheelMultiplier: 0.95 })
    lenis.current = instance
    return () => { instance.destroy(); lenis.current = null }
  }, [])
  return useCallback((id: string) => {
    const el = document.getElementById(id)
    if (!el) return
    if (lenis.current) lenis.current.scrollTo(el, { duration: 1.4 })
    else el.scrollIntoView()
  }, [])
}
