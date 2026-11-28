'use client'

// Browser data layer: one Supabase client signed in with the Clerk session, live queries, actions.
import { useAuth } from '@clerk/nextjs'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import type { Role, StaffRole } from './roles'

// ─── rows ──────────────────────────────────────────────────────────────────
export interface Profile {
  id: string; email: string | null; name: string; avatar_url: string | null; phone: string | null
  emergency_contact: string | null; role: Role; monitor_enabled: boolean; monitor_enabled_at: string | null
  needs_support: boolean; camera_active: boolean
  last_location: { lat: number; lng: number; updatedAt: number } | null
  last_active: string | null; created_at: string; mode: Mode; bpm_low: number; bpm_high: number
}
export type Mode = 'normal' | 'sleep' | 'parkinson'
export interface Vitals {
  patient_id: string; bpm: number | null; spo2: number | null; hrv: number | null; stress: number | null
  body_temp: number | null; resp_rate: number | null; bp_sys: number | null; bp_dia: number | null
  heart_rhythm: number | null; tremor_score: number | null; seizure_risk: number | null
  gait_stability: number | null; panic_score: number | null; updated_at: string
}
export type Patient = Profile & { vitals: Vitals | null }
export interface Reading { id: number; recorded_at: string; bpm: number }
export type AlertType = 'cardiac' | 'seizure' | 'panic' | 'parkinson' | 'ptsd' | 'support_request' | 'emergency_sos' | 'general'
export interface Alert {
  id: string; patient_id: string; type: AlertType; status: 'active' | 'resolved'
  created_at: string; resolved_at: string | null
  patient: { id: string; name: string; email: string | null; phone: string | null } | null
}
export interface Message {
  id: number; patient_id: string; sender: 'patient' | 'support' | 'system' | 'ai'; body: string
  media_url: string | null; read: boolean; created_at: string
}
export interface AccessRequest {
  user_id: string; email: string | null; name: string | null; avatar_url: string | null
  requested_role: StaffRole; status: 'pending' | 'approved' | 'rejected'; requested_at: string; reviewed_at: string | null
}
export interface AuditEntry {
  id: number; action: string; performed_by_name: string | null; target_user_name: string | null
  details: string | null; created_at: string
}
export interface Note { id: number; author_id: string; author_name: string | null; note: string; created_at: string }
export interface Medication { id: number; name: string; dosage: string | null; time_of_day: string | null; last_taken_on: string | null }

// ─── client ────────────────────────────────────────────────────────────────
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
export const configured = Boolean(URL_ && KEY)

type ClerkWindow = { Clerk?: { user?: { id: string }; session?: { getToken: () => Promise<string | null> } } }
const clerk = () => (window as unknown as ClerkWindow).Clerk

let client: SupabaseClient | null = null
export function supabase() {
  if (!configured) throw new Error('The database is not connected yet.')
  client ??= createClient(URL_!, KEY!, { accessToken: async () => (await clerk()?.session?.getToken()) ?? null })
  return client
}

function must<T>(res: { data: unknown; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

// ─── live queries ──────────────────────────────────────────────────────────
const cache = new Map<string, unknown>()
type Watch = string | { table: string; filter: string }

/**
 * Runs `load`, then re-runs it whenever a watched table changes.
 * The last result is cached per key so moving between pages is instant.
 */
export function useLive<T>(key: string | null, load: (db: SupabaseClient) => Promise<T>, watch: Watch[]) {
  const { isLoaded, userId } = useAuth()
  const ready = isLoaded && !!userId && !!key && configured
  const cacheKey = `${userId}:${key}`
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>({ key: '' })
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!ready) return
    let alive = true
    let queued: ReturnType<typeof setTimeout> | undefined
    const run = async () => {
      queued = undefined
      try {
        const data = await load(supabase())
        cache.set(cacheKey, data)
        if (alive) setState({ key: cacheKey, data })
      } catch (e) {
        if (alive) setState((s) => ({ key: cacheKey, data: s.key === cacheKey ? s.data : undefined, error: (e as Error).message }))
      }
    }
    // coalesce bursts of changes into one reload
    const soon = () => { queued ??= setTimeout(run, 250) }
    run()
    const channel = supabase().channel(`${cacheKey}:${Math.random().toString(36).slice(2)}`)
    for (const w of watch) {
      const filter = typeof w === 'string' ? { table: w } : w
      channel.on('postgres_changes', { event: '*', schema: 'public', ...filter }, soon)
    }
    channel.subscribe()
    // safety net if the socket drops
    const poll = setInterval(() => { if (!document.hidden) soon() }, 20_000)
    document.addEventListener('visibilitychange', soon)
    return () => {
      alive = false
      clearTimeout(queued)
      clearInterval(poll)
      document.removeEventListener('visibilitychange', soon)
      supabase().removeChannel(channel)
    }
    // `key` identifies the query; load/watch are rebuilt every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, cacheKey, tick])

  const fresh = state.key === cacheKey
  const data = fresh && state.data !== undefined ? state.data : (cache.get(cacheKey) as T | undefined)
  const error = !configured ? 'The database is not connected yet.' : fresh ? state.error : undefined
  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { data, error, loading: data === undefined && !error, reload }
}

const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v)
const own = (table: string, id: string): Watch => ({ table, filter: `patient_id=eq.${id}` })

export function useMe() {
  const { userId } = useAuth()
  return useLive(
    userId ? 'me' : null,
    async (db) => must<Patient | null>(await db.from('profiles').select('*, vitals(*)').eq('id', userId!).maybeSingle()
      .then((r) => ({ ...r, data: r.data && { ...r.data, vitals: one(r.data.vitals) } }))),
    [{ table: 'profiles', filter: `id=eq.${userId}` }, { table: 'vitals', filter: `patient_id=eq.${userId}` }],
  )
}

/** Everyone this account may see (the database decides: admins all, doctors their patients). */
export function usePeople() {
  return useLive('people', async (db) => {
    const rows = must<(Profile & { vitals: Vitals | Vitals[] | null })[]>(
      await db.from('profiles').select('*, vitals(*)').order('last_active', { ascending: false, nullsFirst: false }))
    return rows.map((p) => ({ ...p, vitals: one(p.vitals) })) as Patient[]
  }, ['profiles', 'vitals', 'doctor_assignments'])
}

export function usePatients() {
  const { data, ...rest } = usePeople()
  return { ...rest, data: data?.filter((p) => p.role === 'patient' || p.role === 'pending') }
}

export function useAlerts(patientId?: string) {
  return useLive(`alerts:${patientId ?? 'all'}`, async (db) => {
    let q = db.from('alerts').select('*, patient:profiles(id, name, email, phone)')
      .order('status').order('created_at', { ascending: false }).limit(500)
    if (patientId) q = q.eq('patient_id', patientId)
    return must<Alert[]>(await q)
  }, [patientId ? own('alerts', patientId) : 'alerts'])
}

export function useReadings(patientId: string | undefined, hours: number) {
  return useLive(patientId ? `ecg:${patientId}:${hours}` : null, async (db) => {
    const since = new Date(Date.now() - hours * 3_600_000).toISOString()
    const rows = must<Reading[]>(await db.from('ecg_readings').select('id, recorded_at, bpm')
      .eq('patient_id', patientId!).gte('recorded_at', since).order('recorded_at', { ascending: false }).limit(1000))
    return rows.reverse()
  }, [own('ecg_readings', patientId ?? '')])
}

export function useChat(patientId: string | undefined) {
  return useLive(patientId ? `chat:${patientId}` : null, async (db) => {
    const rows = must<Message[]>(await db.from('chat_messages').select('*')
      .eq('patient_id', patientId!).order('created_at', { ascending: false }).limit(200))
    return rows.reverse()
  }, [own('chat_messages', patientId ?? '')])
}

/** Latest message per patient, for the support inbox. */
export function useInbox() {
  return useLive('inbox', async (db) => {
    const rows = must<Pick<Message, 'patient_id' | 'body' | 'created_at' | 'sender' | 'read'>[]>(
      await db.from('chat_messages').select('patient_id, body, created_at, sender, read')
        .order('created_at', { ascending: false }).limit(1000))
    const map = new Map<string, { body: string; at: string; unread: number }>()
    for (const m of rows) {
      const entry = map.get(m.patient_id) ?? { body: m.body, at: m.created_at, unread: 0 }
      if (m.sender === 'patient' && !m.read) entry.unread++
      map.set(m.patient_id, entry)
    }
    return map
  }, ['chat_messages'])
}

export const useRequests = () => useLive('requests', async (db) =>
  must<AccessRequest[]>(await db.from('admin_requests').select('*').order('requested_at', { ascending: false })), ['admin_requests'])

export const useAudit = () => useLive('audit', async (db) =>
  must<AuditEntry[]>(await db.from('audit_log').select('*').order('created_at', { ascending: false }).limit(200)), ['audit_log'])

export const useAssignments = () => useLive('assignments', async (db) =>
  must<{ doctor_id: string; patient_id: string }[]>(await db.from('doctor_assignments').select('doctor_id, patient_id')), ['doctor_assignments'])

export const useNotes = (patientId: string) => useLive(`notes:${patientId}`, async (db) =>
  must<Note[]>(await db.from('doctor_notes').select('*').eq('patient_id', patientId).order('created_at', { ascending: false })), [own('doctor_notes', patientId)])

export const useMedications = (patientId: string | undefined) => useLive(patientId ? `meds:${patientId}` : null, async (db) =>
  must<Medication[]>(await db.from('medications').select('*').eq('patient_id', patientId!).order('time_of_day')), [own('medications', patientId ?? '')])

// ─── actions ───────────────────────────────────────────────────────────────
/** Run a change, tell the user what happened, and never fail silently. */
export async function act(work: () => PromiseLike<{ error: { message: string } | null }>, done?: string) {
  try {
    const { error } = await work()
    if (error) throw new Error(error.message)
    if (done) toast.success(done)
    return true
  } catch (e) {
    toast.error((e as Error).message || 'Something went wrong')
    return false
  }
}

const myId = () => clerk()?.user?.id ?? ''
export const actions = {
  setMonitor: (id: string, on: boolean, name: string) =>
    act(() => supabase().rpc('set_monitor', { p_patient: id, p_enabled: on }), `Monitoring ${on ? 'on' : 'off'} · ${name}`),
  setAllMonitors: (on: boolean) =>
    act(() => supabase().rpc('set_all_monitors', { p_enabled: on }), `Monitoring ${on ? 'on' : 'off'} for all patients`),
  resolveAlert: (id: string) => act(() => supabase().rpc('resolve_alert', { p_alert: id }), 'Marked safe'),
  endSupport: (id: string) => act(() => supabase().rpc('end_support', { p_patient: id }), 'Support session resolved'),
  requestHelp: (kind: 'support_request' | 'emergency_sos') => act(() => supabase().rpc('create_help_request', { p_kind: kind })),
  reviewRequest: (id: string, ok: boolean) =>
    act(() => supabase().rpc('review_request', { p_user: id, p_approve: ok }), ok ? 'Access approved' : 'Request declined'),
  setRole: (id: string, role: Role) => act(() => supabase().rpc('set_role', { p_user: id, p_role: role }), 'Access updated'),
  assignDoctor: (doctor: string, patient: string, on: boolean) =>
    act(() => supabase().rpc('assign_doctor', { p_doctor: doctor, p_patient: patient, p_assigned: on }), on ? 'Doctor assigned' : 'Doctor removed'),
  send: (patientId: string, sender: 'patient' | 'support' | 'system', body: string, media?: string) =>
    act(() => supabase().from('chat_messages').insert({ patient_id: patientId, sender, sender_id: myId(), body, media_url: media ?? null })),
  markRead: (ids: number[]) => act(() => supabase().from('chat_messages').update({ read: true }).in('id', ids)),
  saveSettings: (id: string, mode: Mode, low: number, high: number) =>
    act(() => supabase().rpc('update_patient_settings', { p_patient: id, p_mode: mode, p_low: low, p_high: high }), 'Settings saved'),
  clearChat: (patientId: string) => act(() => supabase().from('chat_messages').delete().eq('patient_id', patientId), 'Chat history cleared'),
  updateMe: (patch: Partial<Pick<Profile, 'phone' | 'emergency_contact' | 'needs_support' | 'camera_active' | 'last_location' | 'last_active'>>, done?: string) =>
    act(() => supabase().from('profiles').update(patch).eq('id', myId()), done),
  addNote: (patientId: string, note: string, author: string) =>
    act(() => supabase().from('doctor_notes').insert({ patient_id: patientId, author_id: myId(), author_name: author, note }), 'Note saved'),
  removeNote: (id: number) => act(() => supabase().from('doctor_notes').delete().eq('id', id), 'Note removed'),
  addMedication: (patientId: string, m: { name: string; dosage: string; time_of_day: string }) =>
    act(() => supabase().from('medications').insert({ ...m, patient_id: patientId, created_by: myId() }), 'Medication added'),
  removeMedication: (id: number) => act(() => supabase().from('medications').delete().eq('id', id), 'Medication removed'),
  takeMedication: (id: number, day: string | null) => act(() => supabase().from('medications').update({ last_taken_on: day }).eq('id', id)),
}
