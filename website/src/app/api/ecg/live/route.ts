// The patient's browser posts the heart rate of its connected ECG monitor here, so the care team sees the same number.
import { auth } from '@clerk/nextjs/server'
import { ECG_MONITOR, postedBpm } from '@/lib/ecg-live'
import { adminDb, dbReady } from '@/lib/session'

export async function POST(request: Request) {
  const { userId } = await auth()
  if (!userId) return Response.json({ error: 'Sign in first' }, { status: 401 })
  if (!dbReady) return Response.json({ ok: false })
  const bpm = postedBpm(await request.json().catch(() => null))
  if (bpm === null) return Response.json({ error: 'Send a heart rate between 30 and 220' }, { status: 400 })

  const db = adminDb()
  const { data: me } = await db.from('profiles').select('monitor_enabled, bpm_low, bpm_high').eq('id', userId).maybeSingle()
  if (!me?.monitor_enabled) return Response.json({ ok: false, monitoring: false })

  const results = await Promise.all([
    // a medical kit that owns this record (source = 'device') is left alone
    db.from('vitals').update({ bpm, updated_at: new Date().toISOString() }).eq('patient_id', userId).eq('source', 'generated'),
    db.from('ecg_readings').insert({
      patient_id: userId, bpm, source: 'device', motion: { monitor: ECG_MONITOR },
      is_anomaly: bpm < me.bpm_low || bpm > me.bpm_high,
    }),
  ])
  const failed = results.find((r) => r.error)?.error
  if (failed) {
    console.error('ecg live:', failed.message)
    return Response.json({ error: 'Could not store the reading' }, { status: 500 })
  }
  return Response.json({ ok: true })
}
