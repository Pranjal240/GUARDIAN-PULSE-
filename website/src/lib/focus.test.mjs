import test from 'node:test'
import assert from 'node:assert/strict'
import { focusIds, isCurrent, isPatient } from './vitals.ts'

const now = Date.parse('2026-11-28T10:00:00Z')
const seen = (id, minutes) => ({ id, last_active: minutes == null ? null : new Date(now - minutes * 60000).toISOString() })

test('current means signed in within the last three hours', () => {
  assert.equal(isCurrent(seen('a', 1), now), true)
  assert.equal(isCurrent(seen('b', 179), now), true)
  assert.equal(isCurrent(seen('c', 181), now), false)
  assert.equal(isCurrent(seen('d', null), now), false)
})

test('only current people are watched, but an open SOS is never hidden', () => {
  const patients = [seen('here', 5), seen('gone', 600), seen('sos', 600), seen('old-support', 600), seen('safe-sos', 600)]
  const alerts = [
    { patient_id: 'sos', type: 'emergency_sos', status: 'active' },
    { patient_id: 'old-support', type: 'support_request', status: 'active' },
    { patient_id: 'safe-sos', type: 'emergency_sos', status: 'resolved' },
  ]
  assert.deepEqual([...focusIds(patients, alerts, now)].sort(), ['here', 'sos'])
})

test('an open heart or seizure alarm is never hidden either', () => {
  const patients = [seen('heart', 600), seen('fit', 600), seen('mood', 600)]
  const alerts = ['cardiac', 'seizure', 'panic'].map((type, i) => ({ patient_id: patients[i].id, type, status: 'active' }))
  assert.deepEqual([...focusIds(patients, alerts, now)].sort(), ['fit', 'heart'])
})

test('staff who are being monitored or asking for help are listed with the patients', () => {
  assert.equal(isPatient({ role: 'patient' }), true)
  assert.equal(isPatient({ role: 'pending' }), true)
  assert.equal(isPatient({ role: 'admin', monitor_enabled: true }), true)
  assert.equal(isPatient({ role: 'doctor', needs_support: true }), true)
  assert.equal(isPatient({ role: 'admin', monitor_enabled: false, needs_support: false }), false)
  assert.equal(isPatient({ role: 'doctor' }), false)
})
