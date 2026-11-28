'use client'

/**
 * live-sweep-ecg.tsx — Guardian Pulse Dashboard
 * Real-time 4-second sweep ECG canvas at 500 Hz (2000 points ring buffer).
 * Matches NPG Lite Cardio visual and processing specs.
 * 
 * Features:
 *  - Moving write-head (left to right) with 24-sample blank erase gap ahead.
 *  - Precision ECG grid: minor 0.04s, major 0.20s.
 *  - Vertical scale: -1.0 to +1.0 normalized units (with 1x, 1.5x, 2x zoom).
 *  - Red circular markers over accepted R-peaks.
 *  - Large live BPM display and heart pulsing animation on beats.
 *  - Single-use ticket authentication over WSS to Railway backend.
 *  - Device pairing card when no hardware is paired.
 */

import React, { useEffect, useRef, useState, useCallback } from 'react'
import { useAuth } from '@clerk/nextjs'
import { Activity, AlertCircle, Heart, Pause, Play, RefreshCw, ZoomIn, Link as LinkIcon, CheckCircle2, ArrowDownUp, Info, X } from 'lucide-react'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://guardian-pulse-production.up.railway.app'
const BACKEND_WS = process.env.NEXT_PUBLIC_BACKEND_WS || 'wss://guardian-pulse-production.up.railway.app'

const BUFFER_SIZE = 2000 // 4 seconds at 500 Hz
const GAP_SAMPLES = 24   // 24-sample blank gap ahead of write head

export function LiveSweepECG({ className }: { className?: string }) {
  const { getToken, isSignedIn } = useAuth()

  // UI States
  const [deviceState, setDeviceState] = useState<'no_device' | 'connecting' | 'offline' | 'poor_signal' | 'live'>('connecting')
  const [pairedDeviceId, setPairedDeviceId] = useState<string | null>(null)
  const [liveBpm, setLiveBpm] = useState<number | null>(null)
  const [heartFlash, setHeartFlash] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [zoom, setZoom] = useState<number>(2.0) // default 2x zoom for clear clinical view
  const [invertLead, setInvertLead] = useState<boolean>(false)
  const [backendInverted, setBackendInverted] = useState<boolean>(false)
  const [showPlacementInfo, setShowPlacementInfo] = useState<boolean>(false)
  const [pairError, setPairError] = useState<string | null>(null)
  const [pairingLoading, setPairingLoading] = useState(false)

  // Pairing inputs
  const [inputDeviceId, setInputDeviceId] = useState('')
  const [inputClaimCode, setInputClaimCode] = useState('')

  // Canvas & Sweep Buffers
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const wsRef = useRef<WebSocket | null>(null)
  const isPausedRef = useRef(false)
  isPausedRef.current = isPaused

  const zoomRef = useRef(2.0)
  zoomRef.current = zoom

  const invertLeadRef = useRef(false)
  invertLeadRef.current = invertLead

  // Ring buffer holding normalized ECG values (-1.0 to +1.0)
  const ringBuffer = useRef<Float32Array>(new Float32Array(BUFFER_SIZE))
  const rPeakBuffer = useRef<Uint8Array>(new Uint8Array(BUFFER_SIZE))
  const writeHead = useRef<number>(0)
  const flashTimer = useRef<NodeJS.Timeout | null>(null)

  // ─── 1. Check Device Pairing Status ──────────────────────────────────────────
  const checkDeviceStatus = useCallback(async () => {
    if (!isSignedIn) return
    try {
      setDeviceState('connecting')
      const token = await getToken()
      if (!token) return

      const res = await fetch(`${BACKEND_URL}/api/device/me`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      const data = await res.json()

      if (data.paired && data.device) {
        setPairedDeviceId(data.device.deviceId)
        connectToLiveStream()
      } else {
        setPairedDeviceId(null)
        setDeviceState('no_device')
      }
    } catch (err) {
      console.error('Failed to check device status:', err)
      setDeviceState('offline')
    }
  }, [isSignedIn, getToken])

  // ─── 2. Connect to Live WebSocket via Single-Use Ticket ──────────────────────
  const connectToLiveStream = useCallback(async () => {
    try {
      if (wsRef.current) {
        wsRef.current.close()
        wsRef.current = null
      }

      const token = await getToken()
      if (!token) return

      // Request 30-second single-use ticket
      const ticketRes = await fetch(`${BACKEND_URL}/api/ecg/ticket`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      })

      if (!ticketRes.ok) {
        const err = await ticketRes.json()
        if (err.error?.includes('No device paired')) {
          setDeviceState('no_device')
          return
        }
        setDeviceState('offline')
        return
      }

      const { ticket } = await ticketRes.json()
      const ws = new WebSocket(`${BACKEND_WS}/ws/live?ticket=${ticket}`)
      wsRef.current = ws

      ws.onopen = () => {
        setDeviceState('connecting')
      }

      ws.onmessage = (event) => {
        if (isPausedRef.current) return

        try {
          const msg = JSON.parse(event.data)

          if (msg.type === 'STATUS') {
            setDeviceState(msg.online ? 'live' : 'offline')
            if (!msg.online) setLiveBpm(null)
          } else if (msg.type === 'ECG_FRAME') {
            setDeviceState(msg.signalGood ? 'live' : 'poor_signal')
            if (msg.bpm !== null) setLiveBpm(msg.bpm)
            if (msg.isInverted !== undefined) setBackendInverted(msg.isInverted)

            // Trigger visual heart flash on detected R-peak
            if (msg.hasRPeak && msg.signalGood) {
              setHeartFlash(true)
              if (flashTimer.current) clearTimeout(flashTimer.current)
              flashTimer.current = setTimeout(() => setHeartFlash(false), 200)
            }

            // Ingest incoming samples into 2000-point ring buffer
            const samples = msg.filtered || []
            for (let i = 0; i < samples.length; i++) {
              const head = writeHead.current
              ringBuffer.current[head] = samples[i]
              rPeakBuffer.current[head] = (msg.hasRPeak && i === Math.floor(samples.length / 2)) ? 1 : 0
              writeHead.current = (head + 1) % BUFFER_SIZE
            }
          }
        } catch (e) {
          console.error('Failed to parse frame message:', e)
        }
      }

      ws.onclose = () => {
        setDeviceState('offline')
      }

      ws.onerror = () => {
        setDeviceState('offline')
      }
    } catch (err) {
      console.error('Stream connection error:', err)
      setDeviceState('offline')
    }
  }, [getToken])

  // ─── 3. Handle Claiming / Pairing Device ─────────────────────────────────────
  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault()
    setPairError(null)
    setPairingLoading(true)

    try {
      const token = await getToken()
      const res = await fetch(`${BACKEND_URL}/api/device/claim`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          deviceId: inputDeviceId.trim(),
          claimCode: inputClaimCode.trim()
        })
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to claim device')
      }

      setPairedDeviceId(data.deviceId)
      setInputDeviceId('')
      setInputClaimCode('')
      connectToLiveStream()
    } catch (err: any) {
      setPairError(err.message)
    } finally {
      setPairingLoading(false)
    }
  }

  // ─── 4. Visibility Listener (Handle Tab Background / Resume) ─────────────────
  useEffect(() => {
    checkDeviceStatus()

    const handleVisibility = () => {
      if (document.hidden) {
        if (wsRef.current) wsRef.current.close()
      } else {
        checkDeviceStatus()
      }
    }

    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      if (wsRef.current) wsRef.current.close()
    }
  }, [checkDeviceStatus])

  // ─── 5. Canvas Render Loop (4s Sweep at 60fps) ───────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let animationId: number

    const render = () => {
      const width = canvas.width
      const height = canvas.height
      const currentHead = writeHead.current
      const currentZoom = zoomRef.current

      // Clear Canvas Background
      ctx.fillStyle = '#080c09'
      ctx.fillRect(0, 0, width, height)

      // ── Draw Medical ECG Paper Grid (Crisp Pink / Coral) ──
      // Minor grid = 0.04s (20 samples out of 2000 = 1% width)
      // Major grid = 0.20s (100 samples out of 2000 = 5% width)
      const minorStepX = width / 100
      const majorStepX = width / 20

      // Minor Grid Lines (0.04s)
      ctx.lineWidth = 0.6
      ctx.strokeStyle = 'rgba(235, 87, 87, 0.16)'
      ctx.beginPath()
      for (let x = 0; x <= width; x += minorStepX) {
        ctx.moveTo(x, 0)
        ctx.lineTo(x, height)
      }
      for (let y = 0; y <= height; y += minorStepX) {
        ctx.moveTo(0, y)
        ctx.lineTo(width, y)
      }
      ctx.stroke()

      // Major Grid Lines (0.20s)
      ctx.lineWidth = 1.2
      ctx.strokeStyle = 'rgba(235, 87, 87, 0.36)'
      ctx.beginPath()
      for (let x = 0; x <= width; x += majorStepX) {
        ctx.moveTo(x, 0)
        ctx.lineTo(x, height)
      }
      for (let y = 0; y <= height; y += majorStepX) {
        ctx.moveTo(0, y)
        ctx.lineTo(width, y)
      }
      ctx.stroke()

      // Center baseline
      ctx.lineWidth = 1.0
      ctx.strokeStyle = 'rgba(235, 87, 87, 0.55)'
      ctx.beginPath()
      ctx.moveTo(0, height / 2)
      ctx.lineTo(width, height / 2)
      ctx.stroke()

      // ── Draw 4-Second Sweeping ECG Trace ──
      ctx.lineWidth = 2.4
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      ctx.strokeStyle = '#5fd697' // Medical emerald green
      ctx.shadowColor = '#5fd697'
      ctx.shadowBlur = 6

      ctx.beginPath()
      let isDrawing = false

      for (let i = 0; i < BUFFER_SIZE; i++) {
        // Compute distance from write head to create 24-sample blank erase gap ahead
        const distAhead = (i - currentHead + BUFFER_SIZE) % BUFFER_SIZE
        if (distAhead <= GAP_SAMPLES) {
          isDrawing = false
          continue
        }

        const x = (i / BUFFER_SIZE) * width
        // Map normalized -1..+1 to canvas height with zoom
        const rawSample = ringBuffer.current[i]
        const sampleVal = (invertLeadRef.current ? -rawSample : rawSample) * currentZoom
        const y = (height / 2) - (sampleVal * (height * 0.42))

        if (!isDrawing) {
          ctx.moveTo(x, y)
          isDrawing = true
        } else {
          ctx.lineTo(x, y)
        }
      }
      ctx.stroke()
      ctx.shadowBlur = 0 // Reset glow

      // ── Draw Red Circular Markers Over Accepted R-Peaks ──
      for (let i = 0; i < BUFFER_SIZE; i++) {
        const distAhead = (i - currentHead + BUFFER_SIZE) % BUFFER_SIZE
        if (distAhead <= GAP_SAMPLES) continue

        if (rPeakBuffer.current[i] === 1) {
          const x = (i / BUFFER_SIZE) * width
          const rawSample = ringBuffer.current[i]
          const sampleVal = (invertLeadRef.current ? -rawSample : rawSample) * currentZoom
          const y = (height / 2) - (sampleVal * (height * 0.42))

          ctx.fillStyle = '#ff4d4d'
          ctx.shadowColor = '#ff4d4d'
          ctx.shadowBlur = 8
          ctx.beginPath()
          ctx.arc(x, y, 4.5, 0, 2 * Math.PI)
          ctx.fill()
          ctx.shadowBlur = 0
        }
      }

      // ── Draw Glowing Vertical Write-Head Marker Line ──
      const headX = (currentHead / BUFFER_SIZE) * width
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
      ctx.lineWidth = 2.0
      ctx.shadowColor = 'rgba(255, 255, 255, 0.9)'
      ctx.shadowBlur = 5
      ctx.beginPath()
      ctx.moveTo(headX, 0)
      ctx.lineTo(headX, height)
      ctx.stroke()
      ctx.shadowBlur = 0

      animationId = requestAnimationFrame(render)
    }

    render()

    return () => {
      cancelAnimationFrame(animationId)
    }
  }, [deviceState])

  return (
    <div className={`relative overflow-hidden rounded-3xl border border-white/10 bg-[#0d120f]/80 p-5 backdrop-blur-xl shadow-2xl ${className}`}>
      {/* Header Controls & Status */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
            <Activity className="size-6 text-emerald-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-semibold text-white tracking-wide">Live ECG Sweep Monitor</h3>
              {pairedDeviceId && (
                <span className="rounded-full bg-white/5 border border-white/10 px-2.5 py-0.5 font-mono text-xs text-muted-foreground">
                  {pairedDeviceId}
                </span>
              )}
              {backendInverted && (
                <span
                  className="flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-400"
                  title="Lead I electrode polarity was reversed; auto-inversion active to ensure upright QRS peaks and accurate BPM"
                >
                  <ArrowDownUp className="size-2.5" /> Auto-Polarity
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400">500 Hz · 4s Sweep · Pan-Tompkins QRS Detection</p>
          </div>
        </div>

        {/* Live Status Pill & BPM Counter */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/40 px-4 py-2">
            <Heart className={`size-5 transition-transform duration-150 ${heartFlash ? 'scale-125 text-red-500 fill-red-500' : 'text-zinc-500'}`} />
            <div>
              <span className="font-mono text-2xl font-bold text-white">
                {liveBpm !== null ? liveBpm : '--'}
              </span>
              <span className="ml-1 text-xs text-zinc-400">BPM</span>
            </div>
          </div>

          {/* State Badge */}
          <div className="flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium">
            {deviceState === 'live' && (
              <span className="flex items-center gap-1.5 text-emerald-400 border-emerald-500/30 bg-emerald-500/10">
                <span className="size-2 rounded-full bg-emerald-400 animate-pulse" /> LIVE STREAM
              </span>
            )}
            {deviceState === 'connecting' && (
              <span className="flex items-center gap-1.5 text-amber-400 border-amber-500/30 bg-amber-500/10">
                <RefreshCw className="size-3 animate-spin" /> CONNECTING
              </span>
            )}
            {deviceState === 'offline' && (
              <span className="flex items-center gap-1.5 text-zinc-400 border-zinc-700 bg-zinc-800/50">
                <span className="size-2 rounded-full bg-zinc-500" /> DEVICE OFFLINE
              </span>
            )}
            {deviceState === 'poor_signal' && (
              <span className="flex items-center gap-1.5 text-amber-400 border-amber-500/30 bg-amber-500/10">
                <AlertCircle className="size-3" /> NO CONTACT
              </span>
            )}
            {deviceState === 'no_device' && (
              <span className="flex items-center gap-1.5 text-sky-400 border-sky-500/30 bg-sky-500/10">
                <LinkIcon className="size-3" /> UNPAIRED
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Main Display Area */}
      <div className="relative mt-4">
        {deviceState === 'no_device' ? (
          /* Pair Your Device Form */
          <div className="flex min-h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-black/20 p-8 text-center">
            <div className="flex size-14 items-center justify-center rounded-full bg-sky-500/10 border border-sky-500/20 mb-4">
              <LinkIcon className="size-7 text-sky-400" />
            </div>
            <h4 className="text-lg font-semibold text-white">Pair Your ESP32 ECG Device</h4>
            <p className="mt-1 max-w-md text-sm text-zinc-400">
              Enter your hardware Device ID and the one-time claim code to securely bind your BioAmp ECG monitor.
            </p>

            <form onSubmit={handleClaim} className="mt-6 flex flex-col gap-3 w-full max-w-sm">
              <input
                type="text"
                placeholder="Device ID (e.g. GP-PND08PYD)"
                value={inputDeviceId}
                onChange={(e) => setInputDeviceId(e.target.value.toUpperCase())}
                className="rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 font-mono text-sm text-white placeholder-zinc-500 focus:border-sky-500 focus:outline-none"
                required
              />
              <input
                type="text"
                placeholder="Claim Code (e.g. FZR9-2LZL)"
                value={inputClaimCode}
                onChange={(e) => setInputClaimCode(e.target.value.toUpperCase())}
                className="rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 font-mono text-sm text-white placeholder-zinc-500 focus:border-sky-500 focus:outline-none"
                required
              />

              {pairError && (
                <p className="text-xs text-red-400 flex items-center justify-center gap-1">
                  <AlertCircle className="size-3.5" /> {pairError}
                </p>
              )}

              <button
                type="submit"
                disabled={pairingLoading}
                className="mt-2 flex items-center justify-center gap-2 rounded-xl bg-sky-500 py-2.5 text-sm font-semibold text-black transition-transform hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50"
              >
                {pairingLoading ? <RefreshCw className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                Pair Device
              </button>
            </form>
          </div>
        ) : (
          /* Live Canvas View */
          <div className="relative overflow-hidden rounded-2xl border border-white/10 shadow-inner">
            <canvas
              ref={canvasRef}
              width={1000}
              height={320}
              className="w-full h-[320px] block cursor-crosshair"
            />

            {/* Offline or No Signal Banner */}
            {deviceState === 'offline' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 backdrop-blur-sm z-10">
                <AlertCircle className="size-10 text-zinc-500 mb-2" />
                <p className="text-sm font-medium text-white">ESP32 Device Offline</p>
                <p className="text-xs text-zinc-400 mt-1">Turn on your ESP32 monitor or connect to Wi-Fi to start streaming</p>
                <button
                  onClick={connectToLiveStream}
                  className="mt-4 flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/20"
                >
                  <RefreshCw className="size-3.5" /> Reconnect
                </button>
              </div>
            )}

            {/* Electrode Placement Modal */}
            {showPlacementInfo && (
              <div className="absolute inset-x-4 top-4 z-20 rounded-2xl border border-white/15 bg-[#121915]/95 p-5 backdrop-blur-xl shadow-2xl text-white">
                <div className="flex items-center justify-between pb-3 border-b border-white/10">
                  <div className="flex items-center gap-2">
                    <Activity className="size-5 text-emerald-400" />
                    <h4 className="font-semibold text-sm">BioAmp EXG Electrode Placement Guide (Lead I)</h4>
                  </div>
                  <button
                    onClick={() => setShowPlacementInfo(false)}
                    className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="size-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 my-4 text-xs">
                  <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3">
                    <div className="flex items-center gap-2 font-bold text-red-400 mb-1">
                      <span className="size-2 rounded-full bg-red-400" />
                      Red Cable (IN+)
                    </div>
                    <p className="text-zinc-300">Attach to <strong>Right Wrist</strong> (or Right Arm).</p>
                  </div>
                  <div className="rounded-xl border border-white/20 bg-black/40 p-3">
                    <div className="flex items-center gap-2 font-bold text-zinc-200 mb-1">
                      <span className="size-2 rounded-full bg-zinc-400" />
                      Black Cable (IN-)
                    </div>
                    <p className="text-zinc-300">Attach to <strong>Left Wrist</strong> (or Left Arm).</p>
                  </div>
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
                    <div className="flex items-center gap-2 font-bold text-amber-400 mb-1">
                      <span className="size-2 rounded-full bg-amber-400" />
                      Yellow Cable (REF)
                    </div>
                    <p className="text-zinc-300">Attach to <strong>Back of Hand</strong> or bony prominence.</p>
                  </div>
                </div>
                <div className="rounded-xl bg-black/40 border border-white/10 p-3 text-xs text-zinc-400 space-y-1">
                  <p className="text-emerald-400 font-medium">💡 Why were my heartbeats pointing downwards?</p>
                  <p>
                    In standard Lead I ECG, reversing the Red and Black electrodes inverts the voltage polarity, causing downward R-peak spikes.
                    Our system automatically detects and flips this in real time, but you can also use the <strong>Invert</strong> button below or physically swap the Red & Black electrodes on your wrists.
                  </p>
                </div>
              </div>
            )}

            {/* Controls Floating Overlay */}
            <div className="absolute bottom-3 right-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-black/70 px-3 py-1.5 backdrop-blur-md">
              <button
                onClick={() => setIsPaused(!isPaused)}
                className="flex items-center gap-1 text-xs font-medium text-zinc-300 hover:text-white"
                title={isPaused ? 'Resume Sweep' : 'Pause Sweep'}
              >
                {isPaused ? <Play className="size-3.5 text-emerald-400" /> : <Pause className="size-3.5 text-amber-400" />}
                {isPaused ? 'Resume' : 'Pause'}
              </button>

              <span className="text-zinc-600">|</span>

              <button
                onClick={() => setInvertLead(!invertLead)}
                className={`flex items-center gap-1 rounded px-2 py-0.5 text-xs font-mono transition-colors ${
                  invertLead
                    ? 'bg-amber-500/25 text-amber-300 border border-amber-500/40 font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
                title="Manually invert ECG waveform polarity"
              >
                <ArrowDownUp className="size-3" />
                {invertLead ? 'Inverted' : 'Invert'}
              </button>

              <span className="text-zinc-600">|</span>

              <button
                onClick={() => setShowPlacementInfo(!showPlacementInfo)}
                className="flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-mono text-zinc-400 hover:text-white transition-colors"
                title="View electrode placement guide"
              >
                <Info className="size-3 text-sky-400" />
                Placement
              </button>

              <span className="text-zinc-600">|</span>

              <div className="flex items-center gap-1">
                <ZoomIn className="size-3.5 text-zinc-400" />
                {([1.0, 1.5, 2.0, 3.0, 4.0] as const).map((z) => (
                  <button
                    key={z}
                    onClick={() => setZoom(z)}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-mono ${
                      zoom === z ? 'bg-emerald-500/20 text-emerald-400 font-bold' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {z}x
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Safety Notice Footer */}
      <div className="mt-3 flex items-center justify-between text-[11px] text-zinc-500">
        <p>Lead I / BioAmp EXG Single-Channel Filtered Signal</p>
        <p className="font-medium text-amber-500/70">⚠️ Not a medical device. Not for clinical diagnosis.</p>
      </div>
    </div>
  )
}
