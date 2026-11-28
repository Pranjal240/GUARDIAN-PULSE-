import type { SupabaseClient } from '@supabase/supabase-js'

const HELP = ['support_request', 'emergency_sos']

/** Marks one alert safe, and drops the "needs help" flag once no request or SOS is left open. */
export async function closeAlert(db: SupabaseClient, id: string) {
  const closed = await db.rpc('resolve_alert', { p_alert: id })
  if (closed.error) return closed
  const alert = await db.from('alerts').select('patient_id, type').eq('id', id).maybeSingle()
  if (!alert.data || !HELP.includes(alert.data.type)) return alert
  const left = await db.from('alerts').select('id').eq('patient_id', alert.data.patient_id).eq('status', 'active').in('type', HELP).limit(1)
  return left.error || left.data.length ? left : db.rpc('end_support', { p_patient: alert.data.patient_id })
}
