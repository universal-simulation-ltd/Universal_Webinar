// The links a host copies must carry the path the app is served under.
//
// Run: node --experimental-strip-types --test scripts/links.test.mjs

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { absoluteLink } from '../src/lib/links.ts'

test('a hosted copy keeps its base path', () => {
  assert.equal(
    absoluteLink('https://opensource.unisim.co.uk', '/webinar/', 'w/demo-ab12/register'),
    'https://opensource.unisim.co.uk/webinar/w/demo-ab12/register',
  )
})

test('a copy served at the root has no double slash', () => {
  assert.equal(absoluteLink('http://localhost:5179', '/', '/w/demo'), 'http://localhost:5179/w/demo')
})

test('nothing in the app builds a room link from the origin alone', () => {
  const src = fileURLToPath(new URL('../src', import.meta.url))
  for (const file of readdirSync(src, { recursive: true })) {
    if (!/\.tsx?$/.test(file)) continue
    const text = readFileSync(join(src, file), 'utf8')
    assert.doesNotMatch(text, /location\.origin\}\/w\//, file)
  }
})
