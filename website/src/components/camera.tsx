'use client'

// SOS camera: live peer-to-peer video, hand-shake over the camera_signals table,
// with a still frame every few seconds for networks where video cannot connect.
import { motion } from 'framer-motion'
import { CameraOff, Video } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Badge, Head } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import { actions, supabase } from '@/lib/data'

const ICE: RTCConfiguration = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] }

type Signal = {
  id: number; session_id: string; sender: 'patient' | 'viewer'
  kind: 'join' | 'offer' | 'answer' | 'candidate' | 'frame'; payload: Record<string, unknown>
}

const post = (patient_id: string, session_id: string, sender: Signal['sender'], kind: Signal['kind'], payload: object) =>
  supabase().from('camera_signals').insert({ patient_id, session_id, sender, kind, payload })

/** Every signal row for this patient exactly once, in order: live events plus a 3 s catch-up. */
function listen(patientId: string, handle: (s: Signal) => Promise<void> | void) {
  const seen = new Set<number>()
  let queue = Promise.resolve()
  const take = (rows: Signal[]) => {
    for (const row of rows) {
      if (seen.has(row.id)) continue
      seen.add(row.id)
      queue = queue.then(() => handle(row)).catch((e) => console.warn('camera signal', e))
    }
  }
  const catchUp = async () => {
    const { data } = await supabase().from('camera_signals').select('*').eq('patient_id', patientId).order('id')
    take((data ?? []) as Signal[])
  }
  const channel = supabase().channel(`camera:${patientId}:${Math.random()}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'camera_signals', filter: `patient_id=eq.${patientId}` },
      (e) => take([e.new as Signal]))
    .subscribe()
  catchUp()
  const poll = setInterval(catchUp, 3000)
  return () => { clearInterval(poll); supabase().removeChannel(channel) }
}

/** Adds ICE candidates, holding any that arrive before the other side's description. */
function candidates(pc: RTCPeerConnection) {
  const waiting: RTCIceCandidateInit[] = []
  return {
    add: async (c: RTCIceCandidateInit) => { if (pc.remoteDescription) await pc.addIceCandidate(c); else waiting.push(c) },
    flush: async () => { for (const c of waiting.splice(0)) await pc.addIceCandidate(c) },
  }
}

export function CameraBroadcast({ patientId, onClose }: { patientId: string; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [status, setStatus] = useState<'starting' | 'on' | 'denied'>('starting')
  const [watchers, setWatchers] = useState(0)

  useEffect(() => {
    let stopped = false
    let stream: MediaStream | null = null
    let unlisten = () => {}
    let frames: ReturnType<typeof setInterval> | undefined
    const peers = new Map<string, { pc: RTCPeerConnection; ice: ReturnType<typeof candidates> }>()
    const count = () => setWatchers([...peers.values()].filter((p) => p.pc.connectionState === 'connected').length)
    const clear = () => supabase().from('camera_signals').delete().eq('patient_id', patientId)

    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false })
      } catch {
        setStatus('denied')
        return
      }
      if (stopped) { stream.getTracks().forEach((t) => t.stop()); return }
      if (video.current) video.current.srcObject = stream
      await clear()
      await actions.updateMe({ camera_active: true })
      setStatus('on')

      unlisten = listen(patientId, async (s) => {
        if (s.sender !== 'viewer') return
        if (s.kind === 'join' && !peers.has(s.session_id)) {
          const pc = new RTCPeerConnection(ICE)
          peers.set(s.session_id, { pc, ice: candidates(pc) })
          stream!.getTracks().forEach((t) => pc.addTrack(t, stream!))
          pc.onicecandidate = (e) => { if (e.candidate) post(patientId, s.session_id, 'patient', 'candidate', e.candidate.toJSON()).then() }
          pc.onconnectionstatechange = count
          await pc.setLocalDescription(await pc.createOffer())
          await post(patientId, s.session_id, 'patient', 'offer', { sdp: pc.localDescription!.sdp, type: 'offer' })
          return
        }
        const peer = peers.get(s.session_id)
        if (!peer) return
        if (s.kind === 'answer' && !peer.pc.currentRemoteDescription) {
          await peer.pc.setRemoteDescription(s.payload as unknown as RTCSessionDescriptionInit)
          await peer.ice.flush()
        }
        if (s.kind === 'candidate') await peer.ice.add(s.payload as RTCIceCandidateInit)
      })

      const snap = async () => {
        const v = video.current
        if (!v || !v.videoWidth) return
        const canvas = document.createElement('canvas')
        canvas.width = 240; canvas.height = 180
        canvas.getContext('2d')?.drawImage(v, 0, 0, 240, 180)
        await supabase().from('camera_signals').delete().eq('patient_id', patientId).eq('kind', 'frame')
        await post(patientId, 'frame', 'patient', 'frame', { image: canvas.toDataURL('image/jpeg', 0.35) })
      }
      setTimeout(snap, 1500)
      frames = setInterval(snap, 5000)
    })()

    return () => {
      stopped = true
      clearInterval(frames)
      unlisten()
      peers.forEach((p) => p.pc.close())
      if (stream) {
        stream.getTracks().forEach((t) => t.stop())
        actions.updateMe({ camera_active: false })
        clear().then()
      }
    }
  }, [patientId])

  return (
    <motion.div initial={{ opacity: 0, y: 30, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20 }}
      className="glass fixed right-3 bottom-24 z-50 w-[min(92vw,340px)] !border-red/50 p-3">
      <Head title="Emergency camera" sub={watchers ? 'Your care team is watching' : 'Waiting for your care team'}>
        {status === 'on' && <Badge tone="red" live>Live</Badge>}
      </Head>
      {status === 'denied'
        ? <p className="well p-4 text-sm text-muted">Camera access was blocked. Allow it in your browser’s address bar, then try again.</p>
        : <video ref={video} autoPlay playsInline muted className="aspect-[4/3] w-full -scale-x-100 rounded-2xl bg-black object-cover" />}
      <LiquidButton variant="destructive" size="sm" className="mt-3 w-full" onClick={onClose}><CameraOff className="size-4" />Stop camera</LiquidButton>
    </motion.div>
  )
}

export function CameraViewer({ patientId, name }: { patientId: string; name: string }) {
  const video = useRef<HTMLVideoElement>(null)
  const [live, setLive] = useState(false)
  const [frame, setFrame] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const session = crypto.randomUUID()
    const pc = new RTCPeerConnection(ICE)
    const ice = candidates(pc)
    pc.ontrack = (e) => { if (video.current) video.current.srcObject = e.streams[0] }
    pc.onconnectionstatechange = () => setLive(pc.connectionState === 'connected')
    pc.onicecandidate = (e) => { if (e.candidate) post(patientId, session, 'viewer', 'candidate', e.candidate.toJSON()).then() }
    const unlisten = listen(patientId, async (s) => {
      if (s.sender !== 'patient') return
      if (s.kind === 'frame') return setFrame(String(s.payload.image))
      if (s.session_id !== session) return
      if (s.kind === 'offer' && !pc.currentRemoteDescription) {
        await pc.setRemoteDescription(s.payload as unknown as RTCSessionDescriptionInit)
        await ice.flush()
        await pc.setLocalDescription(await pc.createAnswer())
        await post(patientId, session, 'viewer', 'answer', { sdp: pc.localDescription!.sdp, type: 'answer' })
      }
      if (s.kind === 'candidate') await ice.add(s.payload as RTCIceCandidateInit)
    })
    post(patientId, session, 'viewer', 'join', {}).then()
    return () => { unlisten(); pc.close(); setLive(false) }
  }, [patientId, attempt])

  return (
    <div className="well overflow-hidden !border-red/40 p-3">
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><Video className="size-4 text-red" />
        <span className="min-w-0 flex-1 truncate">{name} · emergency camera</span>
        <Badge tone={live ? 'red' : 'beige'} live>{live ? 'Live' : frame ? 'Still frames' : 'Connecting'}</Badge>
      </div>
      <div className="relative aspect-[4/3] max-h-72 w-full overflow-hidden rounded-xl bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {!live && frame && <img src={frame} alt={`Latest still from ${name}`} className="absolute inset-0 size-full -scale-x-100 object-contain" />}
        <video ref={video} autoPlay playsInline muted className={`size-full -scale-x-100 object-contain ${live ? '' : 'opacity-0'}`} />
      </div>
      {!live && <LiquidButton size="sm" className="mt-2" onClick={() => setAttempt((a) => a + 1)}>Reconnect video</LiquidButton>}
    </div>
  )
}
