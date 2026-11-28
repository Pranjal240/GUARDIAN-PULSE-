// Switches one patient's monitoring. Admins for anyone; doctors for their own patients.
import { auth } from '@clerk/nextjs/server'
import { adminDb, dbReady } from '@/lib/session'
import { provisionUserTelemetry, tickTelemetry } from '@/lib/telemetry'
import type { Role } from '@/lib/roles'

export async function POST(request: Request) {
  const { userId } = await auth()
  if (!userId) return Response.json({ error: 'Sign in first' }, { status: 401 })
  if (!dbReady) return Response.json({ error: 'The database is not connected' }, { status: 503 })
  const body = await request.json().catch(() => null) as { patientId?: unknown; on?: unknown } | null
  const patientId = body?.patientId, on = body?.on
  if (typeof patientId !== 'string' || typeof on !== 'boolean') return Response.json({ error: 'Send patientId and on' }, { status: 400 })

  const db = adminDb()
  const { data: me } = await db.from('profiles').select('role, name').eq('id', userId).maybeSingle()
  let allowed = me?.role === 'admin'
  if (me?.role === 'doctor') {
    const link = await db.from('doctor_assignments').select('patient_id').eq('doctor_id', userId).eq('patient_id', patientId).maybeSingle()
    allowed = Boolean(link.data)
  }
  if (!me || !allowed) return Response.json({ error: 'You cannot change this patient’s monitor' }, { status: 403 })
  const { data: patient } = await db.from('profiles').select('role, name').eq('id', patientId).maybeSingle()
  if (!patient) return Response.json({ error: 'Unknown patient' }, { status: 404 })

  // same effect as the database's set_monitor, which only admins may call
  const changed = await db.from('profiles').update({ monitor_enabled: on, monitor_enabled_at: on ? new Date().toISOString() : null }).eq('id', patientId)
  const cleared = on ? [] : await Promise.all(['vitals', 'ecg_readings'].map((t) => db.from(t).delete().eq('patient_id', patientId).eq('source', 'generated')))
  const logged = await db.from('audit_log').insert({
    action: on ? 'monitor_enabled' : 'monitor_disabled', performed_by: userId, performed_by_name: me.name,
    target_user_id: patientId, target_user_name: patient.name, details: `Monitoring switched ${on ? 'on' : 'off'}`,
  })
  const failed = [changed, ...cleared, logged].find((r) => r.error)?.error
  if (failed) {
    console.error('monitor switch:', failed.message)
    return Response.json({ error: 'Could not change the monitor' }, { status: 500 })
  }
  if (on) {
    await provisionUserTelemetry(db, patientId, patient.role as Role)
    await tickTelemetry(db)
  }
  return Response.json({ ok: true })
}
