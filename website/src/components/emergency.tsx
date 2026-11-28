'use client'

// What happens around an alarm: the patient's panel starts the call and shares where they are; both
// sides can see who was told; the care team sees the position on a map.
import { AnimatePresence, motion } from 'framer-motion'
import { BellRing, Camera, Check, MapPin, MessageSquare, Phone, ShieldCheck, Siren } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { ALERT } from '@/components/alert-meta'
import { CameraBroadcast } from '@/components/camera'
import { Badge } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import { actions, useAlerts, useTold, type Alert, type Patient, type Told } from '@/lib/data'

export const URGENT = ['emergency_sos', 'cardiac', 'seizure']
/** The alarm that is still open and recent enough to act on. */
export const openEmergency = (alerts: Alert[] | undefined, now = Date.now()) =>
  alerts?.find((a) => a.status === 'active' && URGENT.includes(a.type) && now - Date.parse(a.created_at) < 6 * 3_600_000)

/** Posts the patient's position to the chat so the care team can find them. */
export function shareLocation(id: string, emergency: boolean) {
  const prefix = emergency ? '🚨📍 EMERGENCY LOCATION: ' : '📍 Patient location: '
  return new Promise<void>((done) => {
    const failed = (why: string) => { actions.send(id, 'system', `${prefix}${why} Please contact the patient directly.`); done() }
    if (!navigator.geolocation) return failed('This browser cannot share location.')
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const lat = coords.latitude, lng = coords.longitude
        actions.send(id, 'system', `${prefix}${lat.toFixed(6)}, ${lng.toFixed(6)}. Map: https://www.google.com/maps?q=${lat},${lng}`)
        await actions.updateMe({ last_location: { lat, lng, updatedAt: Date.now() } })
        done()
      },
      () => failed('Location access was not given.'),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 },
    )
  })
}

/** Keeps the saved position fresh (at most every 5 s) while an alarm is open. */
function useLiveLocation(active: boolean) {
  useEffect(() => {
    if (!active || !navigator.geolocation) return
    let last = 0
    const watch = navigator.geolocation.watchPosition(({ coords }) => {
      if (Date.now() - last < 5000) return
      last = Date.now()
      actions.updateMe({ last_location: { lat: coords.latitude, lng: coords.longitude, updatedAt: last } })
    }, () => {}, { enableHighAccuracy: true, maximumAge: 5000 })
    return () => navigator.geolocation.clearWatch(watch)
  }, [active])
}

const SAY: Record<Told['status'], string> = { queued: 'Waiting', sending: 'Sending', sent: 'Done', failed: 'Failed', not_connected: 'Calling not connected yet' }
const HOW = { app: [BellRing, 'Alert on their screen'], call: [Phone, 'Phone call'], sms: [MessageSquare, 'Text message'] } as const

export function ToldList({ rows }: { rows: Told[] }) {
  if (!rows.length) return <p className="text-xs opacity-80">No one is listed yet. Add emergency contacts and a doctor.</p>
  return (
    <ul className="grid gap-1.5 sm:grid-cols-2">
      {[...rows].reverse().map((t) => {
        const [Icon, how] = HOW[t.channel]
        return (
          <li key={t.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-xl bg-card px-3 py-2 text-ink">
            <Icon className="size-4 shrink-0 text-red" />
            <span className="min-w-0 flex-[1_1_8rem]"><b className="block truncate text-[13px]">{t.name} <span className="font-normal text-muted capitalize">· {t.audience}</span></b><span className="block truncate text-[11.5px] text-muted" title={t.detail ?? undefined}>{how}{t.phone ? ` · ${t.phone}` : ''}</span></span>
            <Badge tone={t.status === 'sent' ? 'green' : t.status === 'failed' ? 'red' : 'beige'} live={t.status === 'sending'}>{SAY[t.status]}</Badge>
          </li>
        )
      })}
    </ul>
  )
}

/** In the patient panel: reacts to any alarm, however it was raised. */
export function EmergencyCenter({ me, camera, setCamera }: { me: Patient; camera: boolean; setCamera: (on: boolean) => void }) {
  const { data: alerts } = useAlerts(me.id)
  const { data: told } = useTold(me.id)
  const alert = openEmergency(alerts)
  const handled = useRef<string | null>(null)
  useLiveLocation(!!alert)

  useEffect(() => {
    if (!alert || handled.current === alert.id) return
    handled.current = alert.id
    setCamera(true)
    // once per alarm, even after a reload
    const seen = `gp-alarm-${alert.id}`
    if (sessionStorage.getItem(seen)) return
    sessionStorage.setItem(seen, '1')
    navigator.vibrate?.([300, 150, 300])
    // send the position first so calls and texts can include it, but never hold them for long
    Promise.race([shareLocation(me.id, true), new Promise((r) => setTimeout(r, 9000))]).then(() => actions.dispatchAlert(alert.id))
  }, [alert, me.id, setCamera])

  // when the alarm closes, so does the call it opened
  useEffect(() => { if (!alert && handled.current) { handled.current = null; setCamera(false) } }, [alert, setCamera])

  return (<>
    <AnimatePresence>
      {alert && (
        <motion.section role="alert" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
          <div className="red-card space-y-3 rounded-[24px] p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-3">
              <span className="grid size-12 place-items-center rounded-full bg-card text-red"><Siren className="gp-beat size-6" /></span>
              <div className="min-w-[200px] flex-1">
                <h2 className="text-xl font-bold">{ALERT[alert.type].label}: help is being contacted</h2>
                <p className="text-sm opacity-90">Your location is updating live. If you are in danger, call 112 now.</p>
              </div>
              <div className="flex flex-wrap gap-3 max-sm:grid max-sm:w-full max-sm:grid-cols-2">
                <LiquidButton variant="beige" onClick={() => window.location.assign('tel:112')}><Phone className="size-4" />Call 112</LiquidButton>
                <LiquidButton variant="outline" onClick={() => { if (window.confirm('Close this alarm and tell your care team you are safe?')) actions.cancelMyAlert(alert.id) }}><Check className="size-4" />I’m safe</LiquidButton>
              </div>
            </div>
            <ToldList rows={told?.filter((t) => t.alert_id === alert.id) ?? []} />
            {!camera && <LiquidButton variant="beige" size="sm" onClick={() => setCamera(true)}><Camera className="size-4" />Turn the camera back on</LiquidButton>}
          </div>
        </motion.section>
      )}
    </AnimatePresence>
    <AnimatePresence>{camera && <CameraBroadcast patientId={me.id} onClose={() => setCamera(false)} />}</AnimatePresence>
  </>)
}

/** Asks for camera, microphone and location now, so an alarm can use them without a prompt. */
export function ReadyCheck() {
  const [state, setState] = useState<'unknown' | 'ready' | 'missing'>('unknown')
  const check = async () => {
    const media = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
      .then((s) => { s.getTracks().forEach((t) => t.stop()); return true }, () => false)
    const place = await new Promise<boolean>((r) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(() => r(true), () => r(false), { timeout: 10000 }) : r(false))
    setState(media && place ? 'ready' : 'missing')
    if (media && place) toast.success('Camera, microphone and location are ready')
    else toast.error(`Allow ${[!media && 'camera and microphone', !place && 'location'].filter(Boolean).join(' and ')} in the address bar`, { duration: 7000 })
  }
  return (
    <div className="well mt-3 flex flex-wrap items-center gap-3 p-3">
      {state === 'ready' ? <ShieldCheck className="size-5 text-green" /> : <MapPin className="size-5 text-red" />}
      <p className="min-w-[180px] flex-1 text-sm">{state === 'ready' ? 'This device is ready for an emergency.' : 'Allow camera, microphone and location in advance. Keep this page open to be reachable in an alarm.'}</p>
      <LiquidButton size="sm" variant={state === 'ready' ? 'accent' : 'solid'} onClick={check}>{state === 'ready' ? 'Check again' : 'Allow now'}</LiquidButton>
    </div>
  )
}

/** Where the patient is, updating as new positions arrive. */
export function LiveMap({ location, name, now }: { location: { lat: number; lng: number; updatedAt: number }; name: string; now: number }) {
  const { lat, lng } = location
  const box = [lng - 0.006, lat - 0.004, lng + 0.006, lat + 0.004].map((n) => n.toFixed(5)).join(',')
  const age = Math.max(0, Math.round((now - location.updatedAt) / 1000))
  return (
    <div className="well overflow-hidden p-3">
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><MapPin className="size-4 text-red" />
        <span className="min-w-0 flex-1 truncate">{name} · location</span>
        <Badge tone={age < 60 ? 'green' : 'beige'} live={age < 60}>{age < 60 ? 'Live' : age < 3600 ? `${Math.round(age / 60)} min ago` : 'Older position'}</Badge>
      </div>
      <iframe title={`Map showing ${name}`} loading="lazy" referrerPolicy="no-referrer" className="h-56 w-full rounded-xl border-0 bg-sand"
        src={`https://www.openstreetmap.org/export/embed.html?bbox=${box}&layer=mapnik&marker=${lat.toFixed(5)},${lng.toFixed(5)}`} />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-xs">{lat.toFixed(5)}, {lng.toFixed(5)}</span>
        <LiquidButton size="sm" onClick={() => window.open(`https://www.google.com/maps?q=${lat},${lng}`, '_blank', 'noopener')}>Open in Google Maps</LiquidButton>
      </div>
    </div>
  )
}
