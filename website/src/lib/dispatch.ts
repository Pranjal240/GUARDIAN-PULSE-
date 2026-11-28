// Calls and texts for an emergency, through Twilio once its three settings are added:
// TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER (server side only).
import type { SupabaseClient } from '@supabase/supabase-js'

export interface Twilio { sid: string; token: string; from: string }

export const twilioFromEnv = (env: Record<string, string | undefined>): Twilio | null =>
  env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM_NUMBER
    ? { sid: env.TWILIO_ACCOUNT_SID, token: env.TWILIO_AUTH_TOKEN, from: env.TWILIO_FROM_NUMBER } : null

const KIND: Record<string, string> = { emergency_sos: 'an SOS emergency', cardiac: 'a heart rate emergency', seizure: 'a possible seizure' }

export function emergencyText({ name, type, location }: { name: string; type: string; location: { lat: number; lng: number } | null }) {
  const where = location ? `Location: https://www.google.com/maps?q=${location.lat},${location.lng}` : 'Their location is not available yet.'
  return `Guardian Pulse alert: ${name} has ${KIND[type] ?? 'an emergency'}. Please contact them now or call 112. ${where}`
}

const xml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!)

export function twilioRequest(t: Twilio, row: { channel: string; phone: string }, text: string) {
  const body = new URLSearchParams({ To: row.phone.replace(/[^\d+]/g, ''), From: t.from })
  if (row.channel === 'call') {
    const spoken = xml(text.replace(/\s*(Location: )?https?:\/\/\S+/g, ' Their location has been sent by text.'))
    body.set('Twiml', `<Response><Say loop="2">${spoken}</Say></Response>`)
  } else body.set('Body', text)
  return { url: `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(t.sid)}/${row.channel === 'call' ? 'Calls' : 'Messages'}.json`, body }
}

/**
 * Sends everything still queued for one alert, exactly once: rows are claimed before anything goes out.
 * `db` must be the server's secret-key client.
 */
export async function dispatchAlert(db: SupabaseClient, alertId: string) {
  const claimed = await db.from('notifications').update({ status: 'sending' }).eq('alert_id', alertId).eq('status', 'queued').select('id, channel, phone, patient_id')
  if (claimed.error) throw new Error(claimed.error.message)
  const rows = claimed.data ?? []
  const result = { sent: 0, failed: 0, notConnected: 0 }
  if (!rows.length) return result

  const twilio = twilioFromEnv(process.env)
  if (!twilio) {
    await db.from('notifications').update({ status: 'not_connected', detail: 'Calling is not connected yet' }).in('id', rows.map((r) => r.id))
    result.notConnected = rows.length
    return result
  }
  const [alert, person] = await Promise.all([
    db.from('alerts').select('type').eq('id', alertId).single(),
    db.from('profiles').select('name, last_location').eq('id', rows[0].patient_id).single(),
  ])
  const text = emergencyText({ name: person.data?.name ?? 'A patient', type: alert.data?.type ?? '', location: person.data?.last_location ?? null })

  await Promise.all(rows.map(async (row) => {
    const { url, body } = twilioRequest(twilio, row as { channel: string; phone: string }, text)
    let problem: string | null = null
    try {
      const res = await fetch(url, { method: 'POST', body, headers: { Authorization: `Basic ${Buffer.from(`${twilio.sid}:${twilio.token}`).toString('base64')}` }, signal: AbortSignal.timeout(10_000) })
      if (!res.ok) problem = String((await res.json().catch(() => null))?.message ?? `Twilio answered ${res.status}`).slice(0, 200)
    } catch (e) {
      problem = (e as Error).message.slice(0, 200)
    }
    result[problem ? 'failed' : 'sent']++
    await db.from('notifications').update(problem ? { status: 'failed', detail: problem } : { status: 'sent', sent_at: new Date().toISOString() }).eq('id', row.id)
  }))
  return result
}
