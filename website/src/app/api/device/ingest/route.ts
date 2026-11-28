// Medical kits post readings here with the key made in the patient's panel:
//   POST /api/device/ingest   Authorization: Bearer gp_…   {"bpm":72,"spo2":98,"location":{"lat":28.6,"lng":77.2},"alarm":"sos"}
import { dispatchAlert } from '@/lib/dispatch'
import { adminDb } from '@/lib/session'

export async function POST(request: Request) {
  const key = request.headers.get('authorization')?.match(/^Bearer (gp_[0-9a-f]{64})$/)?.[1]
  if (!key) return Response.json({ error: 'Send the device key as: Authorization: Bearer <key>' }, { status: 401 })
  const text = await request.text()
  if (text.length > 4000) return Response.json({ error: 'Reading is too large' }, { status: 413 })
  let reading: unknown
  try { reading = JSON.parse(text) } catch { reading = null }
  if (!reading || typeof reading !== 'object' || Array.isArray(reading)) return Response.json({ error: 'Send one JSON object' }, { status: 400 })

  const db = adminDb()
  const { data, error } = await db.rpc('device_ingest', { p_key: key, p_reading: reading })
  if (error) {
    if (error.code === '28000') return Response.json({ error: 'Unknown or removed device key' }, { status: 401 })
    // bad numbers and unknown alarms are the sender's fault; anything else is ours
    if (/^(22|23|P0001)/.test(error.code ?? '')) return Response.json({ error: error.message }, { status: 400 })
    console.error('device ingest:', error.message)
    return Response.json({ error: 'Could not store the reading' }, { status: 500 })
  }
  if (data?.new_alert) await dispatchAlert(db, data.alert).catch((e) => console.error('dispatch:', e.message))
  return Response.json(data)
}
