// Changing a webinar's details, and what a new webinar takes from an old one.
//
// Run: node --experimental-strip-types --test scripts/details.test.mjs

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { detailsPatch, emailsToTell } from '../src/lib/detailsPatch.ts'
import { toLocalInput } from '../src/lib/time.ts'

const NOW = Date.parse('2026-12-25T10:00:00Z')
const current = { title: 'Launch', description: 'Hello', scheduled_at: '2027-01-10T15:30:20.000Z' }
const form = (over = {}) => ({
  title: 'Launch', description: 'Hello', when: toLocalInput(current.scheduled_at), ...over,
})

test('nothing changed sends nothing, seconds included', () => {
  assert.deepEqual(detailsPatch(current, form(), NOW), { patch: {}, problem: null })
})

test('only what changed is sent', () => {
  assert.deepEqual(detailsPatch(current, form({ title: ' New name ' }), NOW).patch, { title: 'New name' })
  assert.deepEqual(detailsPatch(current, form({ description: '' }), NOW).patch, { description: '' })
})

test('a new time is sent as the same instant, whatever the zone', () => {
  const when = '2027-02-01T09:00'
  assert.deepEqual(detailsPatch(current, form({ when }), NOW).patch, {
    scheduled_at: new Date(when).toISOString(),
  })
})

test('the date can be cleared', () => {
  assert.deepEqual(detailsPatch(current, form({ when: '' }), NOW).patch, { scheduled_at: null })
})

test('a passed time and an empty title are refused', () => {
  assert.equal(detailsPatch(current, form({ when: '2026-12-01T09:00' }), NOW).problem, 'past')
  assert.equal(detailsPatch(current, form({ title: '  ' }), NOW).problem, 'title')
})

test('an old time left alone does not block another change', () => {
  const late = { ...current, scheduled_at: '2026-12-01T09:00:00Z' }
  const res = detailsPatch(late, form({ title: 'X', when: toLocalInput(late.scheduled_at) }), NOW)
  assert.deepEqual(res, { patch: { title: 'X' }, problem: null })
})

test('declined people are not told, and nobody twice', () => {
  assert.deepEqual(
    emailsToTell([
      { email: 'A@example.com', status: 'approved' },
      { email: 'a@example.com', status: 'approved' },
      { email: 'b@example.com', status: 'declined' },
      { email: 'c@example.com', status: 'waitlisted' },
    ]),
    ['a@example.com', 'c@example.com'],
  )
})

test('hosting again copies the settings and leaves the old session behind', async () => {
  const { hostAgainSettings, hostAgainPath } = await import('../src/lib/hostAgain.ts')
  const s = hostAgainSettings({
    ...current, slug: 'launch-ab12', capacity: 20, require_approval: true, open_join: false,
    logo_url: 'https://example.com/l.png', pin_required: true, recording_url: 'x', kept_at: 'y',
    shared_doc_url: 'z', host_email: 'h@example.com', custom_questions: [], status: 'ended',
  })
  assert.equal(s.title, 'Launch')
  assert.equal(s.capacity, 20)
  assert.equal(s.require_approval, true)
  for (const key of ['scheduled_at', 'status', 'recording_url', 'shared_doc_url', 'kept_at', 'host_email', 'slug']) {
    assert.ok(!(key in s), key)
  }
  assert.equal(hostAgainPath('launch-ab12'), '/host/new?from=launch-ab12')
})

test('the chat download is safe to open in a spreadsheet', async () => {
  const { buildChatCsv } = await import('../src/lib/csv.ts')
  const csv = buildChatCsv([
    { author_name: 'Zoë', content: 'Hi, "all"\nsecond line', created_at: '2026-12-25T10:00:00Z' },
    { author_name: null, content: '=HYPERLINK("x")', created_at: '2026-12-25T10:01:00Z' },
    // A guest whose details were deleted: the name is blank, not missing.
    { author_name: '', content: 'Bye', created_at: '2026-12-25T10:02:00Z' },
  ])
  assert.equal(
    csv,
    '\uFEFF"Time","Name","Message"\r\n' +
      '"2026-12-25T10:00:00.000Z","Zoë","Hi, ""all""\nsecond line"\r\n' +
      '"2026-12-25T10:01:00.000Z","Guest","\'=HYPERLINK(""x"")"\r\n' +
      '"2026-12-25T10:02:00.000Z","Guest","Bye"',
  )
})
