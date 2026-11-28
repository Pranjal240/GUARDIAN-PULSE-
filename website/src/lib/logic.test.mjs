import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decideAccess, homeFor, canOpen, destination, areasFor, areaOfPath, SUPER_ADMIN_EMAIL } from './roles.ts'
import { setupIssues } from './setup.ts'
import { frameSeconds } from './frame.ts'
import { feedState, bpmStatus, countByDay, responseByDay, bpmBuckets } from './vitals.ts'
import { readFileSync } from 'node:fs'

test('who lands where after signing in', () => {
  assert.deepEqual(decideAccess({ isSuper: true, wanted: 'patient' }), { role: 'admin' })
  assert.deepEqual(decideAccess({ wanted: 'patient' }), { role: 'patient' })
  assert.deepEqual(decideAccess({ wanted: 'admin' }), { role: 'pending', request: 'admin' })
  assert.deepEqual(decideAccess({ role: 'patient', wanted: 'doctor' }), { role: 'pending', request: 'doctor' })
  assert.deepEqual(decideAccess({ role: 'patient', wanted: 'admin', requestStatus: 'rejected' }), { role: 'pending', request: 'admin' })
  assert.deepEqual(decideAccess({ role: 'pending', wanted: 'admin', requestStatus: 'pending' }), { role: 'pending' })
  assert.deepEqual(decideAccess({ role: 'admin', wanted: 'patient' }), { role: 'admin' })
  assert.deepEqual(decideAccess({ role: 'doctor', wanted: 'admin' }), { role: 'doctor' })
})

test('panels are locked to roles', () => {
  assert.equal(homeFor('admin'), '/dashboard')
  assert.equal(homeFor('doctor'), '/doctor')
  assert.equal(homeFor('pending'), '/pending-admin')
  assert.equal(homeFor('patient'), '/patient')
  assert.equal(canOpen('doctor', 'admin'), false)
  assert.equal(canOpen('patient', 'doctor'), false)
  assert.equal(canOpen('pending', 'admin'), false)
  assert.equal(canOpen('admin', 'doctor'), true)
  assert.equal(canOpen('pending', 'patient'), true)
})

test('the database protects the same super admin as the website', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/20261127000000_guardian_pulse.sql', import.meta.url), 'utf8')
  assert.ok(sql.includes(`'${SUPER_ADMIN_EMAIL}'`))
})

test('monitor state follows the switch, then the freshness of the data', () => {
  const now = Date.parse('2026-11-27T10:00:00Z')
  const ago = (s) => new Date(now - s * 1000).toISOString()
  assert.equal(feedState({ monitor_enabled: false }, { updated_at: ago(1) }, now), 'off')
  assert.equal(feedState({ monitor_enabled: true, monitor_enabled_at: ago(2) }, null, now), 'calculating')
  assert.equal(feedState({ monitor_enabled: true, monitor_enabled_at: ago(60) }, { updated_at: ago(5) }, now), 'live')
  assert.equal(feedState({ monitor_enabled: true, monitor_enabled_at: ago(600) }, { updated_at: ago(120) }, now), 'nosignal')
  assert.equal(feedState({ monitor_enabled: true }, null, now), 'nosignal')
})

test('only patients active within the last 3 hours stay live unless an admin enables them', () => {
  const now = Date.parse('2026-11-28T07:30:00Z')
  const hrsAgo = (h) => new Date(now - h * 3_600_000).toISOString()
  assert.equal(feedState({ monitor_enabled: true, monitor_enabled_at: hrsAgo(5), last_active: hrsAgo(1) }, { updated_at: new Date(now - 5000).toISOString() }, now), 'live')
  assert.equal(feedState({ monitor_enabled: true, monitor_enabled_at: hrsAgo(5), last_active: hrsAgo(4) }, { updated_at: new Date(now - 5000).toISOString() }, now), 'off')
  assert.equal(feedState({ monitor_enabled: true, monitor_enabled_at: hrsAgo(0.2), last_active: hrsAgo(24) }, { updated_at: new Date(now - 5000).toISOString() }, now), 'live')
  assert.equal(feedState({ monitor_enabled: false, monitor_enabled_at: null, last_active: hrsAgo(0.1) }, { updated_at: new Date(now - 5000).toISOString() }, now), 'off')
})

test('heart rate bands', () => {
  assert.deepEqual([45, 55, 72, 110, 140].map(bpmStatus), ['critical', 'warning', 'normal', 'warning', 'critical'])
})

test('critical limits set for a patient are honoured', () => {
  const limits = { bpm_low: 45, bpm_high: 150 }
  assert.deepEqual([44, 48, 140, 151].map((n) => bpmStatus(n, limits)), ['critical', 'warning', 'warning', 'critical'])
})

test('charts count real records only', () => {
  const now = new Date('2026-11-27T12:00:00')
  const rows = [{ created_at: '2026-11-27T09:00:00' }, { created_at: '2026-11-27T10:00:00' }, { created_at: '2026-11-25T10:00:00' }, { created_at: '2026-01-01T00:00:00' }]
  assert.deepEqual(countByDay(rows, 3, now).map((d) => d.value), [1, 0, 2])
  const resolved = [
    { created_at: '2026-11-27T09:00:00', resolved_at: '2026-11-27T09:04:00' },
    { created_at: '2026-11-27T10:00:00', resolved_at: '2026-11-27T10:08:00' },
    { created_at: '2026-11-26T10:00:00', resolved_at: null },
  ]
  assert.deepEqual(responseByDay(resolved, 3, now).map((d) => d.value), [null, null, 6])
  assert.deepEqual(bpmBuckets([45, 72, 75, 130]).map((b) => b.value), [1, 0, 2, 0, 0, 1])
  assert.deepEqual(bpmBuckets([]).map((b) => b.value), [0, 0, 0, 0, 0, 0])
})

test('the owner can open every panel and lands on the one they pick', () => {
  assert.deepEqual(areasFor('admin'), ['admin', 'doctor', 'patient'])
  assert.equal(destination('admin', 'admin'), '/dashboard')
  assert.equal(destination('admin', 'doctor'), '/doctor')
  assert.equal(destination('admin', 'patient'), '/patient')
  assert.equal(destination('admin'), '/dashboard')
})

test('a page asked for before signing in opens afterwards, but only inside this site and the account', () => {
  assert.equal(destination('admin', 'admin', '/dashboard/alerts'), '/dashboard/alerts')
  assert.equal(destination('admin', undefined, '/doctor/ecg'), '/doctor/ecg')
  assert.equal(destination('doctor', 'doctor', '/dashboard/alerts'), '/doctor')
  assert.equal(destination('patient', undefined, '//evil.example/dashboard'), '/patient')
  assert.equal(destination('admin', undefined, 'https://evil.example/dashboard'), '/dashboard')
  assert.equal(destination('admin', undefined, '/dashboard/../start'), '/dashboard')
  assert.equal(areaOfPath('/dashboard-x'), undefined)
})

test('a pick never opens a panel the account may not use', () => {
  assert.equal(destination('doctor', 'admin'), '/doctor')
  assert.equal(destination('doctor', 'patient'), '/doctor', 'doctors have only their own panel')
  assert.equal(destination('patient', 'doctor'), '/patient')
  assert.equal(destination('pending', 'admin'), '/pending-admin')
  assert.equal(destination('pending', 'patient'), '/patient')
  assert.deepEqual(areasFor('doctor'), ['doctor'])
  assert.equal(canOpen('doctor', 'patient'), false)
  assert.deepEqual(areasFor('patient'), ['patient'])
})

test('a failing sign-in is explained by its real causes', () => {
  const now = Date.parse('2026-11-28T00:00:00Z'), issuedAt = now / 1000
  const good = { now, issuedAt, claimRole: 'authenticated' }
  const noKey = 'No suitable key was found to decode the JWT'
  assert.deepEqual(setupIssues(good), [])
  assert.deepEqual(setupIssues({ ...good, error: 'Failed to fetch' }), [], 'a network blip is not a setup problem')
  assert.deepEqual(setupIssues({ ...good, error: noKey }), [{ id: 'trust' }])
  assert.deepEqual(setupIssues({ ...good, claimRole: undefined, error: 'permission denied for table profiles' }), [{ id: 'claim' }])
  assert.deepEqual(setupIssues({ ...good, now: now - 330 * 60_000, error: noKey }), [{ id: 'clock', minutes: -330 }, { id: 'trust' }])
  assert.deepEqual(setupIssues({ now, error: noKey }), [{ id: 'trust' }], 'no token to inspect')
})

test('an animation step is never negative and never huge', () => {
  assert.equal(frameSeconds(1016, 1000), 0.016)
  assert.equal(frameSeconds(990, 1000), 0, 'a frame stamped before the last one must not run time backwards')
  assert.equal(frameSeconds(9000, 1000), 0.05, 'a tab returning from the background does not jump')
})
