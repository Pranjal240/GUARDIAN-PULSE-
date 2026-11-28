'use client'

// The real ECG monitor: a 4 second sweep at 500 Hz, over Bluetooth straight from the sensor
// or over Wi-Fi through the Railway backend. While nothing is connected it shows `fallback`.
import { useAuth } from '@clerk/nextjs'
import { ArrowDownUp, Bluetooth, Heart, Pause, Play, Power, Wifi } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Badge, Segment, type Tone } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import { cn } from '@/lib/cn'
import { ECG_RELEASE_MS, ECG_SEND_MS, WAVE_POINTS, packetSamples, postedBpm } from '@/lib/ecg-live'
import { ECGProcessor } from '@/lib/ecg-core/processor'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://guardian-pulse-production.up.railway.app'
const BACKEND_WS = process.env.NEXT_PUBLIC_BACKEND_WS || 'wss://guardian-pulse-production.up.railway.app'

// NPG-Lite BLE identifiers, as in firmware/guardian_ecg_s3
const SERVICE = '4fafc201-1fb5-459e-8fcc-c5c9c331914b'
const DATA = 'beb5483e-36e1-4688-b7f5-ea07361b26a8'
const CONTROL = '0000ff01-0000-1000-8000-00805f9b34fb'
// Nordic UART, used by other ESP32 firmware
const UART = '6e400001-b5a3-f393-e0a9-e50e24dcca9e'
const UART_RX = '6e400002-b5a3-f393-e0a9-e50e24dcca9e'
const UART_TX = '6e400003-b5a3-f393-e0a9-e50e24dcca9e'

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))
const sendReport = (body: object, keepalive = false) =>
  fetch('/api/ecg/live', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive })

const SAMPLES = 2000 // 4 seconds at 500 Hz
const GAP = 24       // blank samples ahead of the write head
const SILENT_MS = 3000

type Status = 'off' | 'connecting' | 'live' | 'poor'
const STATUS: Record<Exclude<Status, 'off'>, { label: string; tone: Tone }> = {
  connecting: { label: 'Waiting for signal', tone: 'beige' },
  live: { label: 'Live signal', tone: 'green' },
  poor: { label: 'No contact', tone: 'red' },
}
const ZOOM = ['1', '2', '3', '4'] as const

export function LiveSweepECG({ className, fallback, onReading, sync = false }: {
  className?: string
  /** shown while no monitor is connected */
  fallback?: ReactNode
  /** undefined: no monitor. null: connected, no trustworthy heart rate. number: measured heart rate. */
  onReading?: (bpm: number | null | undefined) => void
  /** send the heart rate to the care team; only for the signed-in patient's own monitor */
  sync?: boolean
}) {
  const { getToken } = useAuth()
  const [status, setStatus] = useState<Status>('off')
  const [bpm, setBpm] = useState<number | null>(null)
  const [source, setSource] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [beat, setBeat] = useState(false)
  const [paused, setPaused] = useState(false)
  const [flip, setFlip] = useState(false)
  const [zoom, setZoom] = useState<(typeof ZOOM)[number]>('2')
  const [pairing, setPairing] = useState(false)
  const [busy, setBusy] = useState(false)

  const view = useRef({ paused, flip, zoom })
  useEffect(() => { view.current = { paused, flip, zoom } }, [paused, flip, zoom])
  const trace = useRef(new Float32Array(SAMPLES))
  const peaks = useRef(new Uint8Array(SAMPLES))
  const head = useRef(0)
  const lastData = useRef(0)
  const beatTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const attempt = useRef(0) // a newer connect or a disconnect cancels whatever is still in flight
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Web Bluetooth has no bundled types
  const ble = useRef<any>(null)
  const socket = useRef<WebSocket | null>(null)
  const link = useRef({ started: false, sentAt: 0 }) // what the server has been told about this connection

  const push = (value: number) => {
    trace.current[head.current] = value
    peaks.current[head.current] = 0
    head.current = (head.current + 1) % SAMPLES
  }
  // a beat is reported shortly after it happens: mark the tallest of the latest samples
  const markBeat = () => {
    let top = (head.current + SAMPLES - 1) % SAMPLES
    for (let back = 2; back <= 100; back++) {
      const i = (head.current + SAMPLES - back) % SAMPLES
      if (trace.current[i] > trace.current[top]) top = i
    }
    peaks.current[top] = 1
    setBeat(true)
    clearTimeout(beatTimer.current)
    beatTimer.current = setTimeout(() => setBeat(false), 200)
  }

  // driven by the sensor's own data, so a background tab cannot stall it
  const report = (good: boolean, rate: number | null) => {
    if (!sync) return
    const s = link.current, now = Date.now()
    if (now - s.sentAt > ECG_RELEASE_MS) s.started = false // first data, or after a silence long enough to disconnect
    if (now - s.sentAt < ECG_SEND_MS || (!s.started && !good)) return
    s.sentAt = now
    const sign = view.current.flip ? -1 : 1
    const wave = Array.from({ length: WAVE_POINTS }, (_, i) => {
      const v = sign * trace.current[(head.current + i * (SAMPLES / WAVE_POINTS)) % SAMPLES]
      return Math.round(Math.max(-4, Math.min(4, v)) * 1000) / 1000
    })
    sendReport({ bpm: good ? postedBpm(rate) : null, start: !s.started, wave })
      .then(async (res) => { if ((await res.json()).ok) s.started = true })
      .catch(() => null) // the next report tries again
  }

  const disconnect = useCallback(() => {
    attempt.current++
    if (link.current.sentAt) sendReport({ end: true }, true).catch(() => null)
    link.current = { started: false, sentAt: 0 }
    const device = ble.current, ws = socket.current
    ble.current = socket.current = null
    device?.gatt?.disconnect() // the sensor stops sampling when the link drops
    ws?.close()
    clearTimeout(beatTimer.current)
    setStatus('off'); setBpm(null); setBeat(false); setPaused(false)
  }, [])
  useEffect(() => disconnect, [disconnect])
  useEffect(() => {
    window.addEventListener('pagehide', disconnect) // closing the tab counts as disconnecting
    return () => window.removeEventListener('pagehide', disconnect)
  }, [disconnect])

  const begin = (name: string) => {
    disconnect()
    trace.current.fill(0); peaks.current.fill(0); head.current = 0
    setError(null); setPairing(false); setSource(name); setStatus('connecting')
    return attempt.current
  }
  const fail = (id: number, message: string | null) => {
    if (id !== attempt.current) return
    disconnect()
    setError(message)
  }

  const connectBluetooth = async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const bluetooth = (navigator as any).bluetooth
    if (!bluetooth) { setError('This browser has no Web Bluetooth. Use Chrome or Edge on a computer or Android phone.'); return }
    const id = begin('Bluetooth')
    try {
      // every device is listed: ESP32 boards do not all advertise a recognisable name
      const device = await bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: [SERVICE, UART] })
      if (id !== attempt.current) return
      ble.current = device
      let data, control
      // Windows can need a moment, and more than one try, before the services appear
      for (let tries = 1; ; tries++) {
        try {
          const server = await device.gatt.connect()
          await pause(350)
          try {
            const service = await server.getPrimaryService(SERVICE)
            data = await service.getCharacteristic(DATA)
            control = await service.getCharacteristic(CONTROL)
          } catch {
            const service = await server.getPrimaryService(UART)
            data = await service.getCharacteristic(UART_TX)
            control = await service.getCharacteristic(UART_RX).catch(() => null)
          }
          break
        } catch (e) {
          device.gatt.disconnect()
          if (tries === 3 || id !== attempt.current) throw e
          await pause(tries * 600)
        }
      }
      if (id !== attempt.current) { device.gatt.disconnect(); return }
      device.addEventListener('gattserverdisconnected', () => { if (ble.current === device) fail(id, 'The Bluetooth connection was lost.') })
      const processor = new ECGProcessor({ sampleRate: 500 })
      data.addEventListener('characteristicvaluechanged', (event: { target: { value: DataView } }) => {
        if (id !== attempt.current) return
        let last
        for (const raw of packetSamples(event.target.value)) {
          last = processor.processSample(raw)
          push(last.filtered)
          if (last.isRPeak && last.signalGood) markBeat()
        }
        if (!last) return
        lastData.current = Date.now()
        setStatus(last.signalGood ? 'live' : 'poor')
        setBpm(last.signalGood ? last.bpm : null)
        report(last.signalGood, last.bpm)
      })
      await data.startNotifications()
      await control?.writeValue(new TextEncoder().encode('START')).catch(() => null) // some firmware streams unasked
      if (id === attempt.current) setSource(device.name || 'Bluetooth')
    } catch (e) {
      const err = e as Error
      // NotFoundError is the person closing the device chooser
      fail(id, err.name === 'NotFoundError' ? null : err.message || 'Could not connect over Bluetooth.')
    }
  }

  const backend = async (path: string, body?: object) => fetch(`${BACKEND_URL}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await getToken()}`, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  })

  const connectWifi = async () => {
    const id = begin('Wi-Fi')
    try {
      const res = await backend('/api/ecg/ticket')
      const reply = await res.json()
      if (id !== attempt.current) return
      if (!res.ok) {
        if (/no device paired/i.test(reply.error ?? '')) { disconnect(); setPairing(true); return }
        throw new Error(reply.error || 'The monitor service refused the connection.')
      }
      const ws = new WebSocket(`${BACKEND_WS}/ws/live?ticket=${encodeURIComponent(reply.ticket)}`)
      socket.current = ws
      ws.onmessage = (event) => {
        if (id !== attempt.current) return
        let msg
        try { msg = JSON.parse(event.data) } catch { return }
        if (msg.type === 'STATUS' && !msg.online) { setStatus('connecting'); setBpm(null) }
        if (msg.type !== 'ECG_FRAME') return
        for (const value of (msg.filtered ?? []) as number[]) push(value)
        if (msg.hasRPeak && msg.signalGood) markBeat()
        lastData.current = Date.now()
        setStatus(msg.signalGood ? 'live' : 'poor')
        setBpm(msg.signalGood ? msg.bpm : null)
        report(Boolean(msg.signalGood), msg.bpm)
      }
      ws.onclose = () => fail(id, 'The Wi-Fi connection closed.')
    } catch (e) {
      fail(id, e instanceof TypeError ? 'Could not reach the monitor service.' : (e as Error).message)
    }
  }

  const pair = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const text = (k: string) => String(form.get(k) ?? '').trim().toUpperCase()
    setBusy(true); setError(null)
    try {
      const res = await backend('/api/device/claim', { deviceId: text('deviceId'), claimCode: text('claimCode') })
      const reply = await res.json()
      if (!res.ok) throw new Error(reply.error || 'Could not pair this device.')
      await connectWifi()
    } catch (e) {
      setError(e instanceof TypeError ? 'Could not reach the monitor service.' : (e as Error).message)
    } finally { setBusy(false) }
  }

  const connected = status !== 'off'

  // a sensor that goes quiet must not leave its last heart rate on screen
  useEffect(() => {
    if (!connected) return
    const t = setInterval(() => {
      if (lastData.current && Date.now() - lastData.current > SILENT_MS) { setStatus((s) => (s === 'live' ? 'poor' : s)); setBpm(null) }
    }, 1000)
    return () => { clearInterval(t); lastData.current = 0 }
  }, [connected])

  const reading = !connected ? undefined : status === 'live' ? bpm : null
  useEffect(() => { onReading?.(reading) }, [reading, onReading])

  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current
    const g = el?.getContext('2d')
    if (!connected || !el || !g) return
    let frame = 0
    const draw = () => {
      frame = requestAnimationFrame(draw)
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = el.clientWidth, h = el.clientHeight
      const resized = el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)
      if (view.current.paused && !resized) return
      if (resized) { el.width = Math.round(w * dpr); el.height = Math.round(h * dpr) }
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, w, h)

      // ECG paper: a large square is 0.2 s, a small one 0.04 s
      const small = (w / SAMPLES) * 20
      for (const [step, alpha] of [[small, 0.05], [small * 5, 0.16]]) {
        g.strokeStyle = `rgba(95, 214, 151, ${alpha})`
        g.lineWidth = 1
        g.beginPath()
        for (let x = 0; x < w; x += step) { g.moveTo(x, 0); g.lineTo(x, h) }
        for (let y = 0; y < h; y += step) { g.moveTo(0, y); g.lineTo(w, y) }
        g.stroke()
      }

      const gain = Number(view.current.zoom) * (view.current.flip ? -1 : 1) * h * 0.42
      const at = head.current
      const hidden = (i: number) => (i - at + SAMPLES) % SAMPLES < GAP
      const y = (i: number) => h / 2 - trace.current[i] * gain
      g.strokeStyle = '#5fd697'
      g.lineWidth = 1.8
      g.lineJoin = g.lineCap = 'round'
      g.beginPath()
      let pen = false
      for (let i = 0; i < SAMPLES; i++) {
        if (hidden(i)) { pen = false; continue }
        const x = (i / SAMPLES) * w
        if (pen) g.lineTo(x, y(i)); else g.moveTo(x, y(i))
        pen = true
      }
      g.stroke()
      g.fillStyle = '#ff6a60'
      for (let i = 0; i < SAMPLES; i++) {
        if (!peaks.current[i] || hidden(i)) continue
        g.beginPath()
        g.arc((i / SAMPLES) * w, y(i), 3.5, 0, 2 * Math.PI)
        g.fill()
      }
      g.fillStyle = 'rgba(251, 245, 234, 0.8)'
      g.fillRect((at / SAMPLES) * w, 0, 1.5, h)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [connected])

  return (
    <div className={cn('min-w-0 space-y-3', className)}>
      {!connected ? (<>
        {fallback}
        <div className="well flex flex-wrap items-center gap-2 p-3">
          <span className="min-w-0 flex-[1_1_12rem]"><b className="block text-sm">ECG monitor</b><span className="text-xs text-muted">Connect the sensor to see the measured signal.</span></span>
          <LiquidButton size="sm" variant="solid" onClick={connectBluetooth}><Bluetooth className="size-4" />Bluetooth</LiquidButton>
          <LiquidButton size="sm" onClick={connectWifi}><Wifi className="size-4" />Wi-Fi</LiquidButton>
        </div>
        {pairing && (
          <form onSubmit={pair} className="well flex flex-wrap gap-2 p-3">
            <p className="w-full text-xs text-muted">Pair your sensor once, using the codes that came with it.</p>
            <input name="deviceId" required maxLength={11} placeholder="Device ID, GP-XXXXXXXX" aria-label="Device ID" autoComplete="off" className="field min-w-[160px] flex-1 font-mono uppercase" />
            <input name="claimCode" required maxLength={9} placeholder="Claim code, XXXX-XXXX" aria-label="Claim code" autoComplete="off" className="field min-w-[160px] flex-1 font-mono uppercase" />
            <LiquidButton type="submit" size="sm" variant="solid" disabled={busy}>Pair and connect</LiquidButton>
          </form>
        )}
      </>) : (<>
        <div className="ecg-dark relative overflow-hidden rounded-2xl">
          <canvas ref={canvas} className="block h-56 w-full" role="img" aria-label={reading ? `Measured ECG, ${reading} beats per minute` : 'Measured ECG, waiting for a heart rate'} />
          <div className="absolute top-2.5 left-2.5 flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-card"><Badge tone={STATUS[status].tone} live={status === 'live'}>{STATUS[status].label}</Badge></span>
            <span className="font-mono text-[11px] text-mint">{source}</span>
          </div>
          <p className="absolute top-2 right-3 flex items-center gap-2 font-mono text-card">
            <Heart className={cn('size-4 transition-transform duration-150', beat ? 'scale-125 fill-current text-[#ff6a60]' : 'text-mint')} />
            <b className="text-3xl leading-none">{reading ?? '--'}</b><small className="text-xs">bpm</small>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <LiquidButton size="sm" aria-pressed={paused} onClick={() => setPaused(!paused)}>{paused ? <Play className="size-4" /> : <Pause className="size-4" />}{paused ? 'Resume' : 'Pause'}</LiquidButton>
          <LiquidButton size="sm" aria-pressed={flip} onClick={() => setFlip(!flip)}><ArrowDownUp className="size-4" />{flip ? 'Flipped' : 'Flip'}</LiquidButton>
          <div className="max-sm:w-full"><Segment label="Signal size" value={zoom} onChange={setZoom} options={ZOOM.map((id) => ({ id, label: `${id}×` }))} /></div>
          <span className="flex-1" />
          <LiquidButton size="sm" variant="ghost" onClick={disconnect}><Power className="size-4" />Disconnect</LiquidButton>
        </div>
      </>)}
      {error && <p role="alert" className="rounded-2xl border border-red/40 bg-red/10 px-4 py-2.5 text-sm text-blood">{error}</p>}
      <details className="text-xs text-muted">
        <summary className="cursor-pointer font-semibold">Where the electrodes go</summary>
        <p className="mt-1.5 leading-relaxed">Red (IN+) on the right wrist, black (IN−) on the left wrist, yellow (reference) on the back of a hand or another bony spot. If the beats point downwards, swap red and black or press Flip. This single-lead signal is not for diagnosis.</p>
      </details>
    </div>
  )
}
