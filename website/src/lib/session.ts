// Server only: uses the Supabase secret key. Never import this from a client component.
import { auth, currentUser } from '@clerk/nextjs/server'
import { createClient } from '@supabase/supabase-js'
import { redirect } from 'next/navigation'
import { SUPER_ADMIN_EMAIL, canOpen, decideAccess, homeFor, type Area, type Role, type StaffRole } from './roles'
import { ensureTelemetryLoop, ensureUserProvisionedCached, provisionUserTelemetry } from './telemetry'

export const dbReady = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY && process.env.SUPABASE_SECRET_KEY,
)

export function adminDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const secret = process.env.SUPABASE_SECRET_KEY
  if (!url || !secret) throw new Error('DATABASE_NOT_CONNECTED')
  return createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } })
}

function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

/** After sign-in: create or link the profile, apply the access rules, return the role. */
export async function syncAccount(wanted: 'patient' | StaffRole): Promise<Role> {
  const user = await currentUser()
  if (!user) redirect('/sign-in')
  const db = adminDb()

  // only a verified address may link an existing record or match the super admin
  const primary = user.primaryEmailAddress
  const email = primary?.verification?.status === 'verified' ? primary.emailAddress.toLowerCase() : null

  let me = must(await db.from('profiles').select('*').eq('id', user.id).maybeSingle())
  if (!me && email) {
    // copied from the old database under a different sign-in id: move it (child rows follow)
    me = must(await db.from('profiles').update({ id: user.id }).eq('email', email).select().maybeSingle())
  }
  const request = must(await db.from('admin_requests').select('status').eq('user_id', user.id).maybeSingle())

  const decision = decideAccess({
    isSuper: email === SUPER_ADMIN_EMAIL,
    role: me?.role,
    wanted,
    requestStatus: request?.status,
  })

  const name = [user.firstName, user.lastName].filter(Boolean).join(' ') || me?.name || email?.split('@')[0] || 'User'
  const profile = {
    id: user.id,
    name,
    avatar_url: user.imageUrl,
    role: decision.role,
    last_active: new Date().toISOString(),
    ...(email ? { email } : {}),
  }
  must(await db.from('profiles').upsert(profile))

  if (decision.request) {
    must(await db.from('admin_requests').upsert({
      user_id: user.id, email, name, avatar_url: user.imageUrl,
      requested_role: decision.request, status: 'pending',
      requested_at: new Date().toISOString(), reviewed_by: null, reviewed_at: null,
    }))
    must(await db.from('audit_log').insert({
      action: 'admin_request_created', performed_by: user.id, performed_by_name: name,
      target_user_id: user.id, target_user_name: name, details: `${email ?? name} requested ${decision.request} access`,
    }))
  }
  await provisionUserTelemetry(db, user.id, decision.role)
  ensureTelemetryLoop()
  return decision.role
}

/** Layout guard: signed in, known, and allowed in this panel. */
export async function requireArea(area: Area) {
  const { userId } = await auth()
  if (!userId) redirect('/sign-in')
  if (!dbReady) redirect('/start')
  const db = adminDb()
  const me = must(await db.from('profiles').select('role, monitor_enabled').eq('id', userId).maybeSingle())
  if (!me) redirect('/start')
  if (!canOpen(me.role as Role, area)) redirect(homeFor(me.role as Role))
  ensureTelemetryLoop()
  // opening your own panel starts your monitor, unless the care team switched it off
  if (area === 'patient' && !me.monitor_enabled) await provisionUserTelemetry(db, userId, me.role as Role, { forceEnable: true })
  else await ensureUserProvisionedCached(db, userId, me.role as Role)
}
