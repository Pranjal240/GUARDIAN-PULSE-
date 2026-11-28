import { auth } from '@clerk/nextjs/server'
import { adminDb, dbReady } from '@/lib/session'
import { ensureTelemetryLoop, tickTelemetry } from '@/lib/telemetry'

export async function POST() {
  const { userId } = await auth()
  if (!userId) return Response.json({ error: 'Sign in first' }, { status: 401 })
  if (!dbReady) return Response.json({ ok: false })

  ensureTelemetryLoop()
  const db = adminDb()
  const result = await tickTelemetry(db)
  return Response.json({ ok: true, ...result })
}
