import { test } from 'node:test'
import assert from 'node:assert/strict'
import { plan } from './import-firebase.mjs'

const at = Date.parse('2026-04-01T00:00:00Z')
const dump = {
  users: {
    old: { email: 'A@x.test', role: 'patient', name: 'Ann', lastActive: at, createdAt: at },
    new: { email: 'a@x.test', role: 'patient', name: 'Ann', lastActive: at + 1000, needsSupport: true, createdAt: at + 5 },
    boss: { email: 'pranjalmishra2409@gmail.com', role: 'patient' },
    approved: { email: 'ok@x.test', role: 'admin' },
    sneaky: { email: 'no@x.test', role: 'admin', monitorDisabled: false },
    junk: { lastActive: at },
  },
  admin_requests: { approved: { status: 'approved', requestedAt: at } },
  alerts: { a1: { userId: 'old', type: 'emergency_sos', status: 'active', createdAt: at }, a2: { userId: 'gone', createdAt: at }, a3: { userId: 'new', status: 'resolved', createdAt: at } },
  chat_messages: { m1: { userId: 'old', sender: 'patient', text: 'hi', timestamp: at }, m2: { userId: 'new', sender: 'patient', text: '', mediaUrl: 'data:image/jpeg;base64,xx', timestamp: at } },
  audit_log: { l1: { action: 'monitor_disabled', performedBy: 'approved', targetUserId: 'old', timestamp: at } },
}

test('one person per email, children follow, nothing is switched on, unapproved admins lose access', () => {
  const out = plan(dump)
  const by = Object.fromEntries(out.profiles.map((p) => [p.email, p]))
  assert.equal(out.profiles.length, 4)
  assert.equal(by['a@x.test'].id, 'new')
  assert.equal(by['a@x.test'].needs_support, true)
  assert.equal(by['pranjalmishra2409@gmail.com'].role, 'admin')
  assert.equal(by['ok@x.test'].role, 'admin')
  assert.equal(by['no@x.test'].role, 'pending')
  assert.ok(out.profiles.every((p) => p.monitor_enabled === false))
  assert.deepEqual(out.alerts.map((a) => [a.patient_id, a.type, a.status]), [['new', 'emergency_sos', 'active'], ['new', 'general', 'resolved']])
  assert.deepEqual(out.chat_messages.map((m) => m.patient_id), ['new', 'new'])
  assert.equal(out.audit_log[0].target_user_id, 'new')
  assert.equal(out.skipped.usersWithoutEmail, 1)
  assert.equal(out.skipped.orphanRows, 1)
})
