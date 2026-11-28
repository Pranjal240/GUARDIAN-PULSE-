'use client'

/**
 * live-sweep-ecg.tsx — Guardian Pulse Dashboard
 * Real-time 4-second sweep ECG canvas at 500 Hz (2000 points ring buffer).
 * Adapted from Upside Down Labs NPG-Lite-Cardio (Web Bluetooth BLE & WebGL/Canvas).
 * 
 * Features:
 *  - Direct Web Bluetooth Low Energy (BLE) streaming from ESP32-S3 (Zero Wi-Fi noise).
 *  - Dual-mode: Direct BLE (default) + Wi-Fi Cloud fallback.
 *  - Moving write-head (left to right) with 24-sample blank erase gap ahead.
 *  - Precision ECG grid: minor 0.04s, major 0.20s.
 *  - Vertical scale: -1.0 to +1.0 normalized units (with 1x, 1.5x, 2x, 3x, 4x zoom).
 *  - Real-time client-side Pan-Tompkins QRS detection & auto-polarity inversion.
 *  - Red circular markers over detected R-peaks.
 *  - Large live BPM display and heart pulsing animation on beats.
 */

import React, { useEffect, useRef, useState, useCallback } from 'react'
import { useAuth } from '@clerk/nextjs'
import {
  Activity,
  AlertCircle,
  Heart,
  Pause,
  Play,
  RefreshCw,
  ZoomIn,
  Link as LinkIcon,
  CheckCircle2,
  ArrowDownUp,
  Info,
  X,
  Bluetooth,
  Wifi,
  Power
} from 'lucide-react'
import { ECGProcessor } from '@/lib/ecg-core/processor'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://guardian-pulse-production.up.railway.app'
const BACKEND_WS = process.env.NEXT_PUBLIC_BACKEND_WS || 'wss://guardian-pulse-production.up.railway.app'

// NPG-Lite BLE UUIDs
const NPG_SERVICE_UUID = '4fafc201-1fb5-459e-8fcc-c5c9c331914b'
const NPG_DATA_CHAR_UUID = 'beb5483e-36e1-4688-b7f5-ea07361b26a8'
const NPG_CONTROL_CHAR_UUID = '0000ff01-0000-1000-8000-00805f9b34fb'

// Nordic UART Service (NUS) BLE UUIDs (fallback for alternate ESP32 firmware)
const NUS_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e'
const NUS_RX_CHAR_UUID = '6e400002-b5a3-f393-e0a9-e50e24dcca9e'
const NUS_TX_CHAR_UUID = '6e400003-b5a3-f393-e0a9-e50e24dcca9e'

const BUFFER_SIZE = 2000 // 4 seconds at 500 Hz
const GAP_SAMPLES = 24   // 24-sample blank gap ahead of write head

export function LiveSweepECG({ className }: { className?: string }) {
  const { getToken, isSignedIn } = useAuth()

  // Mode Selection: 'ble' (default, low noise) or 'wifi'
  const [streamMode, setStreamMode] = useState<'ble' | 'wifi'>('ble')

  // Connection & Device States
  const [deviceState, setDeviceState] = useState<'disconnected' | 'connecting' | 'live' | 'poor_signal'>('disconnected')
  const [connectedName, setConnectedName] = useState<string>('')
  const [liveBpm, setLiveBpm] = useState<number | null>(null)
  const [heartFlash, setHeartFlash] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [zoom, setZoom] = useState<number>(2.0) // default 2x zoom for clear clinical view
  const [invertLead, setInvertLead] = useState<boolean>(false)
  const [autoInverted, setAutoInverted] = useState<boolean>(false)
  const [showPlacementInfo, setShowPlacementInfo] = useState<boolean>(false)
  const [bleError, setBleError] = useState<string | null>(null)

  // Wi-Fi pairing state
  const [pairedDeviceId, setPairedDeviceId] = useState<string | null>(null)
  const [inputDeviceId, setInputDeviceId] = useState('')
  const [inputClaimCode, setInputClaimCode] = useState('')
  const [pairError, setPairError] = useState<string | null>(null)
  const [pairingLoading, setPairingLoading] = useState(false)

  // Canvas & Sweep Buffers
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const isPausedRef = useRef(false)
  isPausedRef.current = isPaused

  const zoomRef = useRef(2.0)
  zoomRef.current = zoom

  const invertLeadRef = useRef(false)
  invertLeadRef.current = invertLead

  const ringBuffer = useRef<Float32Array>(new Float32Array(BUFFER_SIZE))
  const rPeakBuffer = useRef<Uint8Array>(new Uint8Array(BUFFER_SIZE))
  const writeHead = useRef<number>(0)
  const flashTimer = useRef<NodeJS.Timeout | null>(null)

  // Client-Side Signal Processing Pipeline
  const processorRef = useRef<ECGProcessor>(new ECGProcessor({ sampleRate: 500 }))

  // BLE Refs
  const bleDeviceRef = useRef<any>(null)
  const gattServerRef = useRef<any>(null)
  const dataCharRef = useRef<any>(null)
  const controlCharRef = useRef<any>(null)

  // Wi-Fi WebSocket Ref
  const wsRef = useRef<WebSocket | null>(null)

  // ─── 1. BLE Connection Handler (NPG-Lite & Nordic UART Dual Protocol) ────────
  const connectBLE = async () => {
    setBleError(null)
    setDeviceState('connecting')

    try {
      const nav = typeof navigator !== 'undefined' ? (navigator as any) : null
      if (!nav || !nav.bluetooth) {
        throw new Error('Web Bluetooth is not supported in this browser. Please open in Google Chrome, Microsoft Edge, or Opera.')
      }

      console.log('[BLE] Requesting Bluetooth Device...')
      // acceptAllDevices: true ensures Chrome displays every BLE device without filtering out names
      const device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: [NPG_SERVICE_UUID, NUS_SERVICE_UUID]
      })

      device.addEventListener('gattserverdisconnected', onBleDisconnected)
      bleDeviceRef.current = device
      setConnectedName(device.name || 'BioAmp-ECG')

      // Windows Chrome GATT discovery retry loop (handles OS-level GATT enumeration latency)
      let service: any = null
      let dataChar: any = null
      let controlChar: any = null
      let isNus = false

      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          console.log(`[BLE] Connecting to GATT server (attempt ${attempt}/3)...`)
          const server = await device.gatt.connect()
          gattServerRef.current = server
          await new Promise((r) => setTimeout(r, 350)) // allow OS GATT enumeration

          // Try official NPG-Lite service first
          try {
            service = await server.getPrimaryService(NPG_SERVICE_UUID)
            dataChar = await service.getCharacteristic(NPG_DATA_CHAR_UUID)
            controlChar = await service.getCharacteristic(NPG_CONTROL_CHAR_UUID)
            isNus = false
            console.log('[BLE] NPG-Lite Service connected!')
            break
          } catch (npgErr) {
            console.log('[BLE] NPG service not found, checking Nordic UART Service (NUS)...')
            service = await server.getPrimaryService(NUS_SERVICE_UUID)
            dataChar = await service.getCharacteristic(NUS_TX_CHAR_UUID)
            try {
              controlChar = await service.getCharacteristic(NUS_RX_CHAR_UUID)
            } catch {}
            isNus = true
            console.log('[BLE] Nordic UART Service (NUS) connected!')
            break
          }
        } catch (err) {
          console.warn(`[BLE] GATT attempt ${attempt} failed:`, err)
          try { device.gatt?.disconnect() } catch {}
          if (attempt === 3) throw err
          await new Promise((r) => setTimeout(r, attempt * 600))
        }
      }

      dataCharRef.current = dataChar
      controlCharRef.current = controlChar

      // Reset processor and circular buffers
      processorRef.current.reset()
      ringBuffer.current.fill(0)
      rPeakBuffer.current.fill(0)
      writeHead.current = 0

      // Subscribe to BLE notifications
      dataChar.addEventListener('characteristicvaluechanged', handleBleNotification)
      await dataChar.startNotifications()

      // Send START command if control characteristic is available
      if (controlChar) {
        try {
          await controlChar.writeValue(new TextEncoder().encode('START'))
        } catch (e) {
          console.warn('[BLE] Could not send START command (device may auto-stream):', e)
        }
      }

      console.log(`[BLE] Streaming started (${isNus ? 'NUS' : 'NPG-Lite'} protocol)`)
      setDeviceState('live')
    } catch (err: any) {
      console.error('[BLE] Connection error:', err)
      if (err.name !== 'NotFoundError') {
        setBleError(err.message || 'Failed to connect to Bluetooth device. Ensure device is powered on.')
      }
      setDeviceState('disconnected')
    }
  }

  const processSampleValue = (rawADC: number) => {
    const clamped = Math.max(0, Math.min(4095, rawADC))
    const out = processorRef.current.processSample(clamped)

    const head = writeHead.current
    rPeakBuffer.current[head] = 0 // clear stale peak flag for this slot
    ringBuffer.current[head] = out.filtered
    writeHead.current = (head + 1) % BUFFER_SIZE

    if (out.isRPeak) {
      if (out.rPeakIndex !== null) {
        const peakSlot = ((out.rPeakIndex % BUFFER_SIZE) + BUFFER_SIZE) % BUFFER_SIZE
        rPeakBuffer.current[peakSlot] = 1
      }
      setHeartFlash(true)
      if (flashTimer.current) clearTimeout(flashTimer.current)
      flashTimer.current = setTimeout(() => setHeartFlash(false), 200)
      if (out.bpm !== null) setLiveBpm(out.bpm)
    }

    if (out.isInverted) {
      setAutoInverted(true)
    }
  }

  const handleBleNotification = (event: any) => {
    if (isPausedRef.current) return
    const dataView: DataView = event.target.value
    const len = dataView.byteLength
    if (len === 0) return

    // 1. NUS Packet format: 0xC7, 0x7C sync header + 2-byte ADC samples
    if (len >= 5 && dataView.getUint8(0) === 0xC7 && dataView.getUint8(1) === 0x7C) {
      // 36-byte NUS frame contains up to 16 samples
      for (let offset = 3; offset + 2 <= len; offset += 2) {
        const rawCh0 = (dataView.getUint8(offset) << 8) | dataView.getUint8(offset + 1)
        processSampleValue(rawCh0)
      }
      return
    }

    // 2. NPG-Lite Block format: 7 bytes per sample (Byte 0: counter, Bytes 1-2: CH0 big-endian)
    const sampleLen = 7
    if (len >= sampleLen) {
      for (let offset = 0; offset + sampleLen <= len; offset += sampleLen) {
        const rawCh0 = dataView.getInt16(offset + 1, false) // big-endian
        processSampleValue(rawCh0)
      }
      return
    }

    // 3. Raw 2-byte fallback
    if (len >= 2) {
      const rawCh0 = dataView.getUint16(0, false)
      processSampleValue(rawCh0)
    }
  }

  const disconnectBLE = async () => {
    try {
      if (controlCharRef.current) {
        try {
          await controlCharRef.current.writeValue(new TextEncoder().encode('STOP'))
        } catch {}
      }
      if (dataCharRef.current) {
        try {
          await dataCharRef.current.stopNotifications()
        } catch {}
      }
      if (gattServerRef.current && gattServerRef.current.connected) {
        gattServerRef.current.disconnect()
      }
    } catch (e) {
      console.error('Error during BLE disconnect:', e)
    } finally {
      onBleDisconnected()
    }
  }

  const onBleDisconnected = () => {
    setDeviceState('disconnected')
    setLiveBpm(null)
    bleDeviceRef.current = null
    gattServerRef.current = null
    dataCharRef.current = null
    controlCharRef.current = null
  }

  // ─── 2. Wi-Fi WebSocket Stream (Secondary / Remote Fallback) ────────────────
  const connectToLiveStream = useCallback(async () => {
    try {
      if (wsRef.current) {
        wsRef.current.close()
        wsRef.current = null
      }

      const token = await getToken()
      if (!token) return

      const ticketRes = await fetch(`${BACKEND_URL}/api/ecg/ticket`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      })

      if (!ticketRes.ok) {
        setDeviceState('disconnected')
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
            setDeviceState(msg.online ? 'live' : 'disconnected')
            if (!msg.online) setLiveBpm(null)
          } else if (msg.type === 'ECG_FRAME') {
            setDeviceState(msg.signalGood ? 'live' : 'poor_signal')
            if (msg.bpm !== null) setLiveBpm(msg.bpm)
            if (msg.isInverted !== undefined) setAutoInverted(msg.isInverted)

            if (msg.hasRPeak && msg.signalGood) {
              setHeartFlash(true)
              if (flashTimer.current) clearTimeout(flashTimer.current)
              flashTimer.current = setTimeout(() => setHeartFlash(false), 200)
            }

            const samples = msg.filtered || []
            for (let i = 0; i < samples.length; i++) {
              const head = writeHead.current
              ringBuffer.current[head] = samples[i]
              rPeakBuffer.current[head] = (msg.hasRPeak && i === Math.floor(samples.length / 2)) ? 1 : 0
              writeHead.current = (head + 1) % BUFFER_SIZE
            }
          }
        } catch (e) {
          console.error('Frame error:', e)
        }
      }

      ws.onclose = () => setDeviceState('disconnected')
      ws.onerror = () => setDeviceState('disconnected')
    } catch (err) {
      console.error('Wi-Fi stream error:', err)
      setDeviceState('disconnected')
    }
  }, [getToken])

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
      if (!res.ok) throw new Error(data.error || 'Failed to claim device')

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

  // ─── 3. Canvas Sweep Animation Loop (60 FPS) ─────────────────────────────────
  useEffect(() => {
    let animationId: number

    const render = () => {
      const canvas = canvasRef.current
      if (!canvas) {
        animationId = requestAnimationFrame(render)
        return
      }

      const ctx = canvas.getContext('2d')
      if (!ctx) {
        animationId = requestAnimationFrame(render)
        return
      }

      const width = canvas.width
      const height = canvas.height
      const currentHead = writeHead.current
      const currentZoom = zoomRef.current

      // ── Background & Precision ECG Grid ──
      ctx.fillStyle = '#0a0e0c'
      ctx.fillRect(0, 0, width, height)

      // ECG Grid: Small square = 0.04s (20 samples), Large square = 0.20s (100 samples)
      const minorPx = (width / BUFFER_SIZE) * 20
      const majorPx = minorPx * 5

      // Minor grid
      ctx.strokeStyle = 'rgba(235, 87, 87, 0.16)'
      ctx.lineWidth = 0.5
      ctx.beginPath()
      for (let x = 0; x < width; x += minorPx) {
        ctx.moveTo(x, 0)
        ctx.lineTo(x, height)
      }
      for (let y = 0; y < height; y += minorPx) {
        ctx.moveTo(0, y)
        ctx.lineTo(width, y)
      }
      ctx.stroke()

      // Major grid
      ctx.strokeStyle = 'rgba(235, 87, 87, 0.36)'
      ctx.lineWidth = 1.0
      ctx.beginPath()
      for (let x = 0; x < width; x += majorPx) {
        ctx.moveTo(x, 0)
        ctx.lineTo(x, height)
      }
      for (let y = 0; y < height; y += majorPx) {
        ctx.moveTo(0, y)
        ctx.lineTo(width, y)
      }
      ctx.stroke()

      // ── Draw CRT Glowing Emerald ECG Sweep Trace ──
      ctx.strokeStyle = '#00E676'
      ctx.lineWidth = 2.0
      ctx.shadowColor = '#00E676'
      ctx.shadowBlur = 4
      ctx.beginPath()

      let isDrawing = false

      for (let i = 0; i < BUFFER_SIZE; i++) {
        // Blank erase gap ahead of moving write head
        const distAhead = (i - currentHead + BUFFER_SIZE) % BUFFER_SIZE
        if (distAhead < GAP_SAMPLES) {
          isDrawing = false
          continue
        }

        const x = (i / BUFFER_SIZE) * width
        const rawSample = ringBuffer.current[i]
        const sampleVal = rawSample * currentZoom
        const y = (height / 2) - (sampleVal * (height * 0.42))

        if (!isDrawing) {
          ctx.moveTo(x, y)
          isDrawing = true
        } else {
          ctx.lineTo(x, y)
        }
      }
      ctx.stroke()
      ctx.shadowBlur = 0

      // ── Draw Red R-Peak Markers ──
      for (let i = 0; i < BUFFER_SIZE; i++) {
        const distAhead = (i - currentHead + BUFFER_SIZE) % BUFFER_SIZE
        if (distAhead < GAP_SAMPLES) continue

        if (rPeakBuffer.current[i] === 1) {
          const x = (i / BUFFER_SIZE) * width
          const rawSample = ringBuffer.current[i]
          const sampleVal = rawSample * currentZoom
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
              {connectedName && (
                <span className="rounded-full bg-white/5 border border-white/10 px-2.5 py-0.5 font-mono text-xs text-muted-foreground flex items-center gap-1">
                  <Bluetooth className="size-3 text-sky-400" /> {connectedName}
                </span>
              )}
              {autoInverted && (
                <span
                  className="flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-400"
                  title="Lead I electrode polarity was reversed; auto-inversion active"
                >
                  <ArrowDownUp className="size-2.5" /> Auto-Polarity
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400">500 Hz · 4s Sweep · NPG-Lite BLE & Pan-Tompkins QRS</p>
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

          {/* Mode Switcher & State Badge */}
          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-xl border border-white/10 bg-black/40 p-1 text-xs">
              <button
                onClick={() => setStreamMode('ble')}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition-colors ${
                  streamMode === 'ble' ? 'bg-sky-500/20 text-sky-300 font-bold border border-sky-500/30' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Bluetooth className="size-3" /> Bluetooth
              </button>
              <button
                onClick={() => setStreamMode('wifi')}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition-colors ${
                  streamMode === 'wifi' ? 'bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Wifi className="size-3" /> Wi-Fi
              </button>
            </div>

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
              {deviceState === 'disconnected' && (
                <span className="flex items-center gap-1.5 text-zinc-400 border-zinc-700 bg-zinc-800/50">
                  <span className="size-2 rounded-full bg-zinc-500" /> DISCONNECTED
                </span>
              )}
              {deviceState === 'poor_signal' && (
                <span className="flex items-center gap-1.5 text-amber-400 border-amber-500/30 bg-amber-500/10">
                  <AlertCircle className="size-3" /> NO CONTACT
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Display Area */}
      <div className="relative mt-4">
        {deviceState === 'disconnected' && streamMode === 'ble' ? (
          /* BLE Connect Card */
          <div className="flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-dashed border-sky-500/20 bg-sky-950/10 p-8 text-center">
            <div className="flex size-16 items-center justify-center rounded-2xl bg-sky-500/15 border border-sky-500/30 mb-4 shadow-lg shadow-sky-500/10 animate-pulse">
              <Bluetooth className="size-8 text-sky-400" />
            </div>
            <h4 className="text-xl font-bold text-white tracking-wide">Connect NPG-Lite / BioAmp BLE</h4>
            <p className="mt-2 max-w-md text-xs text-zinc-300 leading-relaxed">
              Direct low-noise Bluetooth streaming at 500 Hz. Eliminates all Wi-Fi RF power interference on your analog BioAmp ECG signal.
            </p>

            {bleError && (
              <div className="mt-3 max-w-md rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-left">
                <p className="text-xs text-red-300 font-semibold flex items-center gap-1.5">
                  <AlertCircle className="size-3.5 shrink-0 text-red-400" />
                  Connection Issue:
                </p>
                <p className="mt-1 text-[11px] text-zinc-300">{bleError}</p>
                <ul className="mt-2 text-[11px] text-zinc-400 list-disc list-inside space-y-0.5">
                  <li>Ensure Bluetooth is turned <strong>ON</strong> in Windows Settings.</li>
                  <li>Verify ESP32-S3 is plugged in and powered.</li>
                  <li>If another tab or app is connected to the ESP32, disconnect it first.</li>
                </ul>
              </div>
            )}

            <button
              onClick={connectBLE}
              className="mt-6 flex items-center gap-2.5 rounded-xl bg-sky-500 px-6 py-3 text-sm font-semibold text-black transition-all hover:bg-sky-400 hover:scale-[1.02] active:scale-[0.98] shadow-lg shadow-sky-500/25"
            >
              <Bluetooth className="size-4" />
              Connect Bluetooth Device
            </button>
            <p className="mt-3 text-[11px] text-zinc-500">
              Compatible with Google Chrome, Microsoft Edge, and Opera
            </p>
          </div>
        ) : deviceState === 'disconnected' && streamMode === 'wifi' && !pairedDeviceId ? (
          /* Wi-Fi Pairing Form */
          <div className="flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-black/20 p-8 text-center">
            <div className="flex size-14 items-center justify-center rounded-full bg-emerald-500/10 border border-emerald-500/20 mb-4">
              <Wifi className="size-7 text-emerald-400" />
            </div>
            <h4 className="text-lg font-semibold text-white">Pair ESP32 via Wi-Fi Cloud</h4>
            <p className="mt-1 max-w-md text-xs text-zinc-400">
              Enter hardware Device ID and claim code to stream via Railway cloud backend.
            </p>

            <form onSubmit={handleClaim} className="mt-6 flex flex-col gap-3 w-full max-w-sm">
              <input
                type="text"
                placeholder="Device ID (e.g. GP-PND08PYD)"
                value={inputDeviceId}
                onChange={(e) => setInputDeviceId(e.target.value.toUpperCase())}
                className="rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 font-mono text-sm text-white placeholder-zinc-500 focus:border-emerald-500 focus:outline-none"
                required
              />
              <input
                type="text"
                placeholder="Claim Code (e.g. FZR9-2LZL)"
                value={inputClaimCode}
                onChange={(e) => setInputClaimCode(e.target.value.toUpperCase())}
                className="rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 font-mono text-sm text-white placeholder-zinc-500 focus:border-emerald-500 focus:outline-none"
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
                className="mt-2 flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-black transition-transform hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50"
              >
                {pairingLoading ? <RefreshCw className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                Pair Wi-Fi Device
              </button>
            </form>
          </div>
        ) : (
          /* Live Canvas Sweep View */
          <div className="relative overflow-hidden rounded-2xl border border-white/10 shadow-inner">
            <canvas
              ref={canvasRef}
              width={1000}
              height={320}
              className="w-full h-[320px] block cursor-crosshair"
            />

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
            <div className="absolute bottom-3 right-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-black/75 px-3 py-1.5 backdrop-blur-md">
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
                onClick={() => {
                  const nextInvert = !invertLead
                  setInvertLead(nextInvert)
                  processorRef.current.setInvert(nextInvert)
                }}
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

              {streamMode === 'ble' && deviceState === 'live' && (
                <>
                  <span className="text-zinc-600">|</span>
                  <button
                    onClick={disconnectBLE}
                    className="flex items-center gap-1 rounded px-2 py-0.5 text-xs font-mono text-red-400 hover:text-red-300 hover:bg-red-500/10 transition-colors"
                    title="Disconnect Bluetooth"
                  >
                    <Power className="size-3" />
                    Disconnect
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Safety Notice Footer */}
      <div className="mt-3 flex items-center justify-between text-[11px] text-zinc-500">
        <p>Lead I / BioAmp EXG Single-Channel Filtered Signal (NPG-Lite Spec)</p>
        <p className="font-medium text-amber-500/70">⚠️ Not a medical device. Not for clinical diagnosis.</p>
      </div>
    </div>
  )
}
