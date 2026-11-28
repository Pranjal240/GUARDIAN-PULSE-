import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emergencyText, twilioFromEnv, twilioRequest } from './dispatch.ts'

const twilio = { sid: 'AC123', token: 'secret', from: '+15550000000' }

test('calling is only connected when all three settings are present', () => {
  assert.equal(twilioFromEnv({ TWILIO_ACCOUNT_SID: 'a', TWILIO_AUTH_TOKEN: 'b' }), null)
  assert.deepEqual(twilioFromEnv({ TWILIO_ACCOUNT_SID: 'a', TWILIO_AUTH_TOKEN: 'b', TWILIO_FROM_NUMBER: '+1' }), { sid: 'a', token: 'b', from: '+1' })
})

test('the message names the person, the emergency and where they are', () => {
  const text = emergencyText({ name: 'Ann', type: 'emergency_sos', location: { lat: 28.6, lng: 77.2 } })
  assert.match(text, /Ann/)
  assert.match(text, /SOS/)
  assert.match(text, /maps\?q=28\.6,77\.2/)
  assert.match(emergencyText({ name: 'Ann', type: 'cardiac', location: null }), /location is not available/i)
})

test('a call speaks the message with names made safe for the call markup', () => {
  const { url, body } = twilioRequest(twilio, { channel: 'call', phone: '+91 98765-43210' }, 'Ann <Dial>+1900</Dial> & co https://x.test/a')
  assert.equal(url, 'https://api.twilio.com/2010-04-01/Accounts/AC123/Calls.json')
  assert.equal(body.get('To'), '+919876543210')
  assert.equal(body.get('From'), '+15550000000')
  assert.doesNotMatch(body.get('Twiml'), /<Dial>/)
  assert.match(body.get('Twiml'), /&lt;Dial&gt;/)
  assert.doesNotMatch(body.get('Twiml'), /https:/, 'links are not read aloud')
})

test('a text message carries the link', () => {
  const { url, body } = twilioRequest(twilio, { channel: 'sms', phone: '9876543210' }, 'Help https://x.test/a')
  assert.match(url, /Messages\.json$/)
  assert.equal(body.get('Body'), 'Help https://x.test/a')
})
