// Sends the queued calls and texts of one alert. Only the patient it belongs to or their staff may ask.
import { auth } from '@clerk/nextjs/server'
import { dispatchAlert } from '@/lib/dispatch'
import { adminDb } from '@/lib/session'

export async function POST(request: Request) {
  const { userId } = await auth()
  if (!userId) return Response.json({ error: 'Sign in first' }, { status: 401 })
  const alertId = String((await request.json().catch(() => null))?.alertId ?? '')
  if (!/^[0-9a-f-]{36}$/i.test(alertId)) return Response.json({ error: 'Unknown alert' }, { status: 400 })

  const db = adminDb()
  const { data: alert } = await db.from('alerts').select('patient_id, status').eq('id', alertId).maybeSingle()
  if (!alert || alert.status !== 'active') return Response.json({ error: 'Unknown alert' }, { status: 404 })
  if (alert.patient_id !== userId) {
    const [{ data: me }, { data: link }] = await Promise.all([
      db.from('profiles').select('role').eq('id', userId).maybeSingle(),
      db.from('doctor_assignments').select('doctor_id').eq('doctor_id', userId).eq('patient_id', alert.patient_id).maybeSingle(),
    ])
    if (me?.role !== 'admin' && !(me?.role === 'doctor' && link)) return Response.json({ error: 'Not allowed' }, { status: 403 })
  }
  return Response.json(await dispatchAlert(db, alertId))
}
