import test from 'node:test'
import assert from 'node:assert/strict'
import { codebook } from './ai-redact.ts'

const people = [
  { id: 'u_1', name: 'Meera Nair', role: 'patient' }, { id: 'u_2', name: 'Meera Shah', role: 'patient' },
  { id: 'u_3', name: 'Kunal', role: 'patient' }, { id: 'u_4', name: 'Dr Asha Rao', role: 'doctor' }, { id: 'u_5', name: 'Test User', role: 'patient' },
]
const book = codebook(people)

test('every person has their own code, the same each time', () => {
  const codes = people.map((p) => book.code(p.id))
  assert.equal(new Set(codes).size, people.length)
  assert.match(codes[0], /^PT-[0-9A-Z]{4}/)
  assert.match(codes[3], /^DR-/)
  assert.equal(codebook([...people].reverse()).code('u_1'), codes[0])
  assert.equal(book.id(codes[2].toLowerCase()), 'u_3')
})

test('names, contact details, links and places never leave', () => {
  const out = book.hide('Meera Nair and kunal: mail meera.nair@x.care, call +91 98765 43210 or 9876543210, at https://maps.google.com/?q=28.61,77.20 near 28.613912, 77.209021. Asha will see.')
  for (const secret of [/meera/i, /nair/i, /kunal/i, /asha/i, /@/, /98765/, /9876543210/, /https?:/, /28\.61/]) assert.doesNotMatch(out, secret)
  assert.ok(out.includes(book.code('u_1')))
})

test('readings, dates and ordinary words are left alone', () => {
  const text = 'On 2026-11-28 blood pressure was 119/77 and heart rate 138. The user asked for a test.'
  assert.equal(book.hide(text), text)
})

test('a shared first name points to both, and codes turn back into names', () => {
  const both = book.hide('How is Meera?')
  assert.ok(both.includes(book.code('u_1')) && both.includes(book.code('u_2')))
  assert.equal(book.show(`${book.code('u_3')} is stable; ${book.code('u_4').toLowerCase()} agrees. PT-ZZZZ`), 'Kunal is stable; Dr Asha Rao agrees. PT-ZZZZ')
})
