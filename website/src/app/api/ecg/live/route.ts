// The patient's browser reports its connected ECG monitor here: heart rate and trace come only from it,
// and the first signal switches monitoring on so the other vitals load beside it.
import { auth } from '@clerk/nextjs/server'
import { ECG_MONITOR, monitorPost } from '@/lib/ecg-live'
import { adminDb, dbReady } from '@/lib/session'
import { provisionUserTelemetry, releaseMonitor, tickTelemetry } from '@/lib/telemetry'
import { initialVitals } from '@/lib/telemetry-model'
import type { Role } from '@/lib/roles'

function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

export async function POST(request: Request) {
  const { userId } = await auth()
  if (!userId) return Response.json({ error: 'Sign in first' }, { status: 401 })
  if (!dbReady) return Response.json({ ok: false })
  const post = monitorPost(await request.json().catch(() => null))
  if (!post) return Response.json({ error: 'That is not a monitor reading' }, { status: 400 })

  try {
    const db = adminDb()
    const me = must(await db.from('profiles').select('role, mode, monitor_enabled, monitor_enabled_at, bpm_low, bpm_high').eq('id', userId).maybeSingle())
    if (!me) return Response.json({ ok: false })
    // a medical kit with its own key owns every vital of this patient
    const kit = await db.from('ecg_readings').select('id', { count: 'exact', head: true }).eq('patient_id', userId).eq('source', 'device').is('motion->>monitor', null)
    if (kit.error) throw new Error(kit.error.message)
    if (kit.count) return Response.json({ ok: false, kit: true })

    if (post.end) {
      await releaseMonitor(db, userId)
      return Response.json({ ok: true, monitoring: false })
    }
    const updated_at = new Date().toISOString()
    if (!me.monitor_enabled) {
      // only a new connection switches monitoring on, so a switch-off by staff holds until the next one
      if (!post.start) return Response.json({ ok: false, monitoring: false })
      // no switch-on time marks monitoring that ends when the monitor disconnects
      must(await db.from('profiles').update({ monitor_enabled: true, monitor_enabled_at: null, ecg_sensor_at: updated_at }).eq('id', userId))
    } else {
      must(await db.from('profiles').update({ ecg_sensor_at: updated_at }).eq('id', userId))
    }

    const current = must(await db.from('vitals').select('*').eq('patient_id', userId).maybeSingle())
    if (current?.source === 'device') {
      must(await db.from('vitals').update({ bpm: post.bpm, updated_at }).eq('patient_id', userId))
    } else {
      // HRV and rhythm come from the heart signal, so generated ones are cleared
      must(await db.from('vitals').upsert({
        ...(current ?? initialVitals(userId, me.mode ?? 'normal', Date.now()).vitals),
        patient_id: userId, bpm: post.bpm, hrv: null, heart_rhythm: null, source: 'device', updated_at,
      }))
    }
    if (post.bpm !== null) {
      const reading = must(await db.from('ecg_readings').insert({
        patient_id: userId, bpm: post.bpm, source: 'device', motion: { monitor: ECG_MONITOR, wave: post.wave },
        is_anomaly: post.bpm < me.bpm_low || post.bpm > me.bpm_high,
      }).select('id').single())
      // only the newest reading keeps its trace
      must(await db.from('ecg_readings').update({ motion: { monitor: ECG_MONITOR } })
        .eq('patient_id', userId).eq('motion->>monitor', ECG_MONITOR).not('motion->wave', 'is', null).lt('id', reading!.id))
    }
    if (post.start) await provisionUserTelemetry(db, userId, me.role as Role)
    await tickTelemetry(db) // on a serverless host nothing else may be advancing the other vitals
    return Response.json({ ok: true })
  } catch (e) {
    console.error('ecg live:', (e as Error).message)
    return Response.json({ error: 'Could not store the reading' }, { status: 500 })
  }
}
