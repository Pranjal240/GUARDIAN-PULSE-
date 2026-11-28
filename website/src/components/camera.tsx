'use client'

// Live emergency call: peer-to-peer video and sound between the patient and their care team, hand-shake
// over the camera_signals table, with a still frame every few seconds where video cannot connect.
import { motion } from 'framer-motion'
import { CameraOff, Mic, Video, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { Badge, Head, Segment } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import { actions, supabase } from '@/lib/data'

// a relay (TURN) server helps strict mobile networks; add it with these settings when you have one
const ICE: RTCConfiguration = {
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    ...(process.env.NEXT_PUBLIC_TURN_URL ? [{ urls: process.env.NEXT_PUBLIC_TURN_URL, username: process.env.NEXT_PUBLIC_TURN_USERNAME, credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL }] : []),
  ],
}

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

const VIDEO: MediaTrackConstraints = { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }

export function CameraBroadcast({ patientId, onClose }: { patientId: string; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const team = useRef<HTMLVideoElement>(null)
  const [status, setStatus] = useState<'starting' | 'on' | 'denied'>('starting')
  const [watchers, setWatchers] = useState(0)
  const [teamVideo, setTeamVideo] = useState(false)
  const [muted, setMuted] = useState(false)

  useEffect(() => {
    let stopped = false
    let stream: MediaStream | null = null
    let unlisten = () => {}
    let frames: ReturnType<typeof setInterval> | undefined
    const peers = new Map<string, { pc: RTCPeerConnection; ice: ReturnType<typeof candidates> }>()
    const count = () => setWatchers([...peers.values()].filter((p) => p.pc.connectionState === 'connected').length)
    const clear = () => supabase().from('camera_signals').delete().eq('patient_id', patientId)
    // browsers may hold back sound until the page has been touched
    const hear = () => team.current?.play().catch(() => setMuted(true))

    ;(async () => {
      try {
        // sound as well if allowed; the picture alone if only that is
        stream = await navigator.mediaDevices.getUserMedia({ video: VIDEO, audio: true })
          .catch(() => navigator.mediaDevices.getUserMedia({ video: VIDEO }))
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
          // leave room for the care team's voice even when this microphone is off
          if (!stream!.getAudioTracks().length) pc.addTransceiver('audio', { direction: 'recvonly' })
          const incoming = new MediaStream()
          pc.ontrack = (e) => {
            incoming.addTrack(e.track)
            e.track.onunmute = () => {
              if (!team.current) return
              team.current.srcObject = incoming
              if (e.track.kind === 'video') setTeamVideo(true)
              hear()
            }
            if (e.track.kind === 'video') e.track.onmute = () => setTeamVideo(false)
          }
          pc.onicecandidate = (e) => { if (e.candidate) post(patientId, s.session_id, 'patient', 'candidate', e.candidate.toJSON()).then() }
          pc.onconnectionstatechange = () => { count(); if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) setTeamVideo(false) }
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

  // on phones the call is part of the page (not floating over it), so bring it into view
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const t = setTimeout(() => {
      const r = box.current?.getBoundingClientRect()
      // only when none of it is on screen: an alarm at the top of the page must not push its banner away
      if (r && (r.top > window.innerHeight || r.bottom < 0)) box.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 400)
    return () => clearTimeout(t)
  }, [])

  return (
    <motion.div initial={{ opacity: 0, y: 30, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20 }}
      ref={box} className="glass fixed right-3 bottom-24 z-50 max-h-[70svh] w-[min(92vw,340px)] scroll-mt-24 overflow-y-auto !border-red/50 p-3 max-sm:static max-sm:max-h-none max-sm:w-full">
      <Head title="Emergency call" sub={watchers ? 'Your care team is connected' : 'Waiting for your care team'}>
        {status === 'on' && <Badge tone="red" live>Live</Badge>}
      </Head>
      <video ref={team} autoPlay playsInline aria-label="Care team" className={teamVideo ? 'mb-2 aspect-[4/3] w-full rounded-2xl bg-black object-cover' : 'sr-only'} />
      {muted && <LiquidButton size="sm" variant="solid" className="mb-2 w-full" onClick={() => team.current?.play().then(() => setMuted(false), () => toast.error('Sound is blocked by the browser'))}><Volume2 className="size-4" />Tap to hear your care team</LiquidButton>}
      {status === 'denied'
        ? <p className="well p-4 text-sm text-muted">Camera access was blocked. Allow it in your browser’s address bar, then try again.</p>
        : <video ref={video} autoPlay playsInline muted aria-label="Your camera" className="aspect-[4/3] w-full -scale-x-100 rounded-2xl bg-black object-cover" />}
      <LiquidButton variant="destructive" size="sm" className="mt-3 w-full" onClick={onClose}><CameraOff className="size-4" />Stop camera</LiquidButton>
    </motion.div>
  )
}

type Talk = 'watch' | 'voice' | 'video'

export function CameraViewer({ patientId, name }: { patientId: string; name: string }) {
  const video = useRef<HTMLVideoElement>(null)
  const self = useRef<HTMLVideoElement>(null)
  const [live, setLive] = useState(false)
  const [frame, setFrame] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [talk, setTalk] = useState<Talk>('watch')
  const [sound, setSound] = useState(false)

  useEffect(() => {
    const session = crypto.randomUUID()
    const pc = new RTCPeerConnection(ICE)
    const ice = candidates(pc)
    let mine: MediaStream | null = null
    let gone = false
    pc.ontrack = (e) => { if (video.current) video.current.srcObject = e.streams[0] ?? new MediaStream([e.track]) }
    pc.onconnectionstatechange = () => setLive(pc.connectionState === 'connected')
    pc.onicecandidate = (e) => { if (e.candidate) post(patientId, session, 'viewer', 'candidate', e.candidate.toJSON()).then() }
    const join = async () => {
      if (talk !== 'watch') {
        mine = await navigator.mediaDevices.getUserMedia({ audio: true, video: talk === 'video' ? VIDEO : false })
          .catch(() => { toast.error('Microphone or camera is blocked, so you are only watching'); return null })
        if (gone) return mine?.getTracks().forEach((t) => t.stop())
        if (self.current) self.current.srcObject = mine
      }
      const unlisten = listen(patientId, async (s) => {
        if (s.sender !== 'patient') return
        if (s.kind === 'frame') return setFrame(String(s.payload.image))
        if (s.session_id !== session) return
        if (s.kind === 'offer' && !pc.currentRemoteDescription) {
          await pc.setRemoteDescription(s.payload as unknown as RTCSessionDescriptionInit)
          // send our own voice and picture back on the lines the patient opened
          for (const track of mine?.getTracks() ?? []) {
            const line = pc.getTransceivers().find((t) => t.receiver.track.kind === track.kind)
            if (line) { await line.sender.replaceTrack(track); line.direction = 'sendrecv' }
          }
          await ice.flush()
          await pc.setLocalDescription(await pc.createAnswer())
          await post(patientId, session, 'viewer', 'answer', { sdp: pc.localDescription!.sdp, type: 'answer' })
        }
        if (s.kind === 'candidate') await ice.add(s.payload as RTCIceCandidateInit)
      })
      if (gone) return unlisten()
      stop = unlisten
      await post(patientId, session, 'viewer', 'join', {})
    }
    let stop = () => {}
    join()
    return () => { gone = true; stop(); pc.close(); mine?.getTracks().forEach((t) => t.stop()); setLive(false) }
  }, [patientId, attempt, talk])

  return (
    <div className="well overflow-hidden !border-red/40 p-3">
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><Video className="size-4 text-red" />
        <span className="min-w-0 flex-1 truncate">{name} · emergency call</span>
        <Badge tone={live ? 'red' : 'beige'} live>{live ? 'Live' : frame ? 'Still frames' : 'Connecting'}</Badge>
      </div>
      <div className="relative aspect-[4/3] max-h-72 w-full overflow-hidden rounded-xl bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {!live && frame && <img src={frame} alt={`Latest still from ${name}`} className="absolute inset-0 size-full -scale-x-100 object-contain" />}
        <video ref={video} autoPlay playsInline muted={!sound} className={`size-full -scale-x-100 object-contain ${live ? '' : 'opacity-0'}`} />
        {talk === 'video' && <video ref={self} autoPlay playsInline muted aria-label="Your camera" className="absolute right-2 bottom-2 w-24 -scale-x-100 rounded-lg border-2 border-card bg-black" />}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Segment<Talk> label="How you take part" value={talk} onChange={(t) => { setTalk(t); if (t !== 'watch') setSound(true) }}
          options={[{ id: 'watch', label: 'Watch' }, { id: 'voice', label: 'Talk' }, { id: 'video', label: 'Video call' }]} />
        <LiquidButton size="sm" variant={sound ? 'solid' : 'default'} aria-pressed={sound} onClick={() => setSound((s) => !s)}>{sound ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}Sound {sound ? 'on' : 'off'}</LiquidButton>
        {talk !== 'watch' && <span className="flex items-center gap-1 text-xs font-semibold text-red"><Mic className="size-3.5" />Your microphone is on</span>}
        {!live && <LiquidButton size="sm" onClick={() => setAttempt((a) => a + 1)}>Reconnect</LiquidButton>}
      </div>
    </div>
  )
}
