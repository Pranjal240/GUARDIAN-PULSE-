import { auth } from '@clerk/nextjs/server'
import { adminDb, dbReady } from '@/lib/session'
import { ensureTelemetryLoop, provisionUserTelemetry, tickTelemetry } from '@/lib/telemetry'

export async function POST() {
  const { userId } = await auth()
  if (!userId) return Response.json({ error: 'Sign in first' }, { status: 401 })
  if (!dbReady) return Response.json({ ok: false })

  ensureTelemetryLoop()
  const db = adminDb()
  const { data: me } = await db.from('profiles').select('role, monitor_enabled').eq('id', userId).maybeSingle()
  if (me && !me.monitor_enabled) {
    await provisionUserTelemetry(db, userId, me.role)
  }
  const result = await tickTelemetry(db)
  return Response.json({ ok: true, ...result })
}
