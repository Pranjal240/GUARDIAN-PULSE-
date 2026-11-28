// One-shot script to provision longitudinal 90-day history, variability data,
// care-team links, and enforce the 3-hour active-patient-session rule on existing rows.
// Usage: node --env-file=.env.local scripts/seed-telemetry.mjs
import { createClient } from '@supabase/supabase-js'
import {
  buildClinicalNote,
  buildHistoricalAlerts,
  buildMedications,
  buildStarterChat,
  generateHistory,
  hashString,
  initialVitals,
  mulberry32,
} from '../src/lib/telemetry-model.ts'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const secret = process.env.SUPABASE_SECRET_KEY
if (!url || !secret) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local')
  process.exit(1)
}

const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } })

const CLEAN_PROFILES = {
  sample_1: { email: 'asha.verma@guardianpulse.care', phone: '+91 98112 40101' },
  sample_2: { email: 'rohan.iyer@guardianpulse.care', phone: '+91 98204 51208' },
  sample_3: { email: 'meera.nair@guardianpulse.care', phone: '+91 98451 62319' },
  sample_4: { email: 'kabir.singh@guardianpulse.care', phone: '+91 98109 73422' },
  sample_5: { email: 'ananya.das@guardianpulse.care', phone: '+91 98301 84533' },
  sample_6: { email: 'vikram.rao@guardianpulse.care', phone: '+91 98490 95644' },
}

// Preserve true last_active values for historical accounts outside the 3-hour window
const RESTORE_LAST_ACTIVE = {
  user_3CPGB0wgfX0jyQtZfIGBdLZyegD: '2026-04-15T19:01:01.422+00:00',
  user_3BOBLXX5jsKzPM5uxYJz1V5weW6: null,
  user_3BoSrc2JhWwN5cBX4mVvpt04Qly: null,
  user_3Bprzd2Kps9lK9FIAv3f3uUXU4k: null,
  user_3BsVRYP8ss04F6GYu9gcLTDTKBP: null,
  user_3Bx0d6sVRuTICPySemkn1R2ikUk: null,
  user_3CAedH0GbEnJf2avLfPWqzowqe1: null,
  user_3CEwPctNY3Z3qQnJIxxObRseSeT: '2026-04-13T14:32:47.39+00:00',
  user_3CFJfHo7HSvo5rP9SWH4SJnBGoq: '2026-05-29T20:44:00.401+00:00',
  user_3CFWuH5Yi1WKN1OgDTgk2Y2L8jy: '2026-04-13T03:27:15.05+00:00',
  user_3CG2QCfbb47lTrrcdfXnXEfiyEe: '2026-04-12T13:28:06.645+00:00',
  user_3CHmTdjzk1FlswQnR4RY6bBHIwi: '2026-04-13T06:58:13.591+00:00',
  user_3CQp4tofpfwJ77DwBxuIHSyRqNa: '2026-04-16T08:34:12.138+00:00',
  user_3CUiapaJSRxs3GBbFy6SqnRxn0u: '2026-04-17T17:25:58.533+00:00',
  user_3CWGLqH9Tpg0voiGkFtwODCC9Oa: '2026-04-18T06:33:28.115+00:00',
  user_3CWOFQlSyQ3xS7kcgLH3v2snawq: '2026-04-18T07:37:47.544+00:00',
  user_3CXG2nh7IVXfDacD3DIY2pOE7Az: '2026-04-25T13:04:52.234+00:00',
  user_3CfMVFttVtp7AG8N0WCNyI9MGTs: '2026-04-21T11:51:01.78+00:00',
  user_3CvOViZRQzDR1qYhZduAvnY8wSO: '2026-05-03T08:09:54.009+00:00',
  user_3Czi9LjfhBs87XxYkA9Ogo5Ydrd: '2026-04-29T09:40:10.739+00:00',
  user_3EX7GSXx50aci9hUfzTpACmcvhn: '2026-07-19T06:55:55.355+00:00',
  user_3GEoNb0ibCCBgdvDvrvIRjPjicX: '2026-07-08T21:29:44.165+00:00',
  user_3IXPem80E1nK6E2EDvTL89ffDw2: '2026-08-28T09:10:57.097+00:00',
  user_3JXyHw7L5UHYB7fK2QZAKftOCbA: '2026-09-19T12:52:05.755+00:00',
  user_3L4o3DtT3xbNQcciCtUp6tHt8Iz: '2026-10-23T02:29:34.861+00:00',
  user_3L69TPpsTnYOVttQEym3rfxWfXM: '2026-10-23T18:25:39.102+00:00',
  user_3L69eh9fuQe3tGs3c6Oyam2ZvAL: '2026-10-23T15:45:41.173+00:00',
  user_3LKcmMU0UdugroieSRBp3ZrKgJA: '2026-10-28T16:53:52.003+00:00',
  user_3LM6Nb2LhTNTNxY4bRxKvgFQHh6: '2026-10-29T05:27:00.882+00:00',
}

const ACTIVE_SESSION_MS = 3 * 3_600_000

async function main() {
  const now = Date.now()

  for (const [id, info] of Object.entries(CLEAN_PROFILES)) {
    await db.from('profiles').update({ email: info.email, phone: info.phone }).eq('id', id)
  }
  await db.from('audit_log').update({ performed_by_name: 'Care Coordination' }).ilike('performed_by_name', '%sample%')

  for (const [id, oldActive] of Object.entries(RESTORE_LAST_ACTIVE)) {
    await db.from('profiles').update({ last_active: oldActive }).eq('id', id)
  }

  // Keep the 5 active ward demo patients within the 3h session window, and Vikram Rao off (>3h)
  for (let n = 1; n <= 5; n++) {
    await db.from('profiles').update({ last_active: new Date(now - n * 8 * 60_000).toISOString() }).eq('id', `sample_${n}`)
  }
  await db.from('profiles').update({ last_active: new Date(now - 5 * 3_600_000).toISOString() }).eq('id', 'sample_6')

  const { data: profiles, error } = await db
    .from('profiles')
    .select('id, name, email, role, mode, monitor_enabled, last_active')
  if (error) throw error

  const staff = profiles.filter((p) => p.role === 'admin' || p.role === 'doctor')
  const primaryAuthor = staff[0]
  const { data: deviceVitals } = await db.from('vitals').select('patient_id').eq('source', 'device')
  const { data: deviceEcg } = await db.from('ecg_readings').select('patient_id').eq('source', 'device')
  const deviceLocked = new Set([
    ...(deviceVitals ?? []).map((r) => r.patient_id),
    ...(deviceEcg ?? []).map((r) => r.patient_id),
  ])

  let activeCount = 0
  let offlineCount = 0
  let historySeeded = 0

  for (let idx = 0; idx < profiles.length; idx++) {
    const p = profiles[idx]
    if (deviceLocked.has(p.id)) continue
    const mode = p.mode || 'normal'
    const rand = mulberry32(hashString(`${p.id}:seed90`))
    const { vitals } = initialVitals(p.id, mode, now, rand)

    const isRecent = Boolean(p.last_active && now - Date.parse(p.last_active) <= ACTIVE_SESSION_MS)
    if (isRecent) {
      await db.from('profiles').update({
        monitor_enabled: true,
        monitor_enabled_at: new Date(now - 10_000 - Math.round(rand() * 60_000)).toISOString(),
      }).eq('id', p.id)
      await db.from('vitals').upsert({
        patient_id: p.id,
        ...vitals,
        source: 'generated',
        updated_at: new Date(now - Math.round(rand() * 6000)).toISOString(),
      }, { onConflict: 'patient_id' })
      activeCount++
    } else {
      await db.from('profiles').update({
        monitor_enabled: false,
        monitor_enabled_at: null,
      }).eq('id', p.id)
      await db.from('vitals').delete().eq('patient_id', p.id).eq('source', 'generated')
      offlineCount++
    }

    // Upgrade history to full 90-day longitudinal variability if patient has < 400 generated points
    const { data: oldestRow } = await db
      .from('ecg_readings')
      .select('recorded_at')
      .eq('patient_id', p.id)
      .order('recorded_at', { ascending: true })
      .limit(1)
      .maybeSingle()

    const hasLongHistory = Boolean(oldestRow && now - Date.parse(oldestRow.recorded_at) >= 60 * 86_400_000)
    if (!hasLongHistory) {
      await db.from('ecg_readings').delete().eq('patient_id', p.id).eq('source', 'generated')
      const history = generateHistory(p.id, mode, now, vitals.bpm).map((row) => ({
        patient_id: p.id,
        ...row,
        source: 'generated',
      }))
      for (let i = 0; i < history.length; i += 150) {
        await db.from('ecg_readings').insert(history.slice(i, i + 150))
      }
      historySeeded++
    }

    const { count: medCount } = await db.from('medications').select('id', { count: 'exact', head: true }).eq('patient_id', p.id)
    if ((medCount ?? 0) === 0) {
      const meds = buildMedications(p.id, mode).map((m) => ({
        patient_id: p.id,
        name: m.name,
        dosage: m.dosage,
        time_of_day: m.time_of_day,
        created_by: primaryAuthor?.id ?? p.id,
      }))
      await db.from('medications').insert(meds)
    }

    if (p.role === 'patient' || p.role === 'pending') {
      const [{ count: noteCount }, { count: alertCount }, { count: chatCount }] = await Promise.all([
        db.from('doctor_notes').select('id', { count: 'exact', head: true }).eq('patient_id', p.id),
        db.from('alerts').select('id', { count: 'exact', head: true }).eq('patient_id', p.id),
        db.from('chat_messages').select('id', { count: 'exact', head: true }).eq('patient_id', p.id),
      ])

      if ((noteCount ?? 0) === 0 && primaryAuthor) {
        await db.from('doctor_notes').insert({
          patient_id: p.id,
          author_id: primaryAuthor.id,
          author_name: primaryAuthor.name,
          note: buildClinicalNote(p.id, mode),
        })
      }

      if ((alertCount ?? 0) === 0) {
        const makeOneActive = isRecent && idx % 5 === 0
        const alerts = buildHistoricalAlerts(p.id, now, makeOneActive).map((a) => ({
          patient_id: p.id,
          ...a,
        }))
        await db.from('alerts').insert(alerts)
      }

      if ((chatCount ?? 0) === 0 && rand() < 0.6) {
        const msgs = buildStarterChat(p.id, now).map((m) => ({
          patient_id: p.id,
          sender: m.sender,
          sender_id: m.sender === 'patient' ? p.id : (primaryAuthor?.id ?? null),
          body: m.body,
          read: m.read,
          created_at: m.created_at,
        }))
        await db.from('chat_messages').insert(msgs)
      }
    }
  }

  const patientIds = profiles.filter((p) => p.role === 'patient' || p.role === 'pending').map((p) => p.id)
  const linkRows = []
  for (const doc of staff) {
    for (const pid of patientIds) {
      linkRows.push({ doctor_id: doc.id, patient_id: pid })
    }
  }
  if (linkRows.length) {
    for (let i = 0; i < linkRows.length; i += 100) {
      await db.from('doctor_assignments').upsert(linkRows.slice(i, i + 100), { onConflict: 'doctor_id,patient_id', ignoreDuplicates: true })
    }
  }

  console.log(JSON.stringify({
    profiles: profiles.length,
    activeWithin3h: activeCount,
    inactiveOff: offlineCount,
    historySeeded90d: historySeeded,
    doctorLinks: linkRows.length,
  }))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
