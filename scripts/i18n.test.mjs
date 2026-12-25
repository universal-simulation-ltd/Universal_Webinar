// Every language has every key and nothing else, keeps the {placeholders}, and
// has no long dash. A new English line fails here until it is translated.
//
// Run: node --experimental-strip-types --test scripts/i18n.test.mjs

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { en } from '../src/i18n/en.ts'
import { TRANSLATIONS } from '../src/i18n/languages.ts'
import { getT, makeBasicTranslator, registerLanguages } from '../src/i18n/runtime.ts'

const flat = (dict) =>
  new Map(Object.entries(dict).flatMap(([ns, keys]) => Object.entries(keys).map(([k, v]) => [`${ns}.${k}`, v])))
const placeholders = (s) => [...s.matchAll(/\{\w+\}/g)].map(String).sort()
const english = flat(en)

test('every suite language is registered', () => {
  assert.deepEqual(Object.keys(TRANSLATIONS).sort(), ['de', 'es', 'fr', 'it', 'pt-BR', 'pt-PT', 'tr'])
})

for (const [lang, dict] of Object.entries({ en, ...TRANSLATIONS })) {
  test(`${lang}: every key, the same placeholders, nothing empty, no long dash`, () => {
    const mine = flat(dict)
    assert.deepEqual([...mine.keys()].sort(), [...english.keys()].sort())
    for (const [key, value] of mine) {
      assert.ok(value.trim(), key)
      assert.doesNotMatch(value, /[\u2013\u2014]/, key)
      assert.deepEqual(placeholders(value), placeholders(english.get(key)), key)
    }
  })
}

test('every key used in the source exists, and every key is used', () => {
  const root = new URL('../src/', import.meta.url)
  const source = readdirSync(root, { recursive: true })
    .filter((f) => /\.tsx?$/.test(f) && !f.startsWith('i18n'))
    .map((f) => readFileSync(new URL(f, root), 'utf8'))
    .join('\n')
  const used = new Set([...source.matchAll(/'([a-z]+\.[a-z0-9_]+)'/g)].map((m) => m[1]))
  const stems = new Set([...english.keys()].map((k) => k.replace(/_(one|other)$/, '')))
  const unused = [...stems].filter((k) => !used.has(k) && !used.has(`${k}_one`) && !used.has(`${k}_other`))
  assert.deepEqual(unused, [])
  for (const m of source.matchAll(/(?:\bt|getT\(\))(?:\.plural|\.rich)?\(\s*'([^']+)'/g)) {
    assert.ok(english.has(m[1]) || english.has(`${m[1]}_other`), m[1])
  }
})

test('the lookup fills, counts and falls back', () => {
  registerLanguages(TRANSLATIONS)
  assert.equal(getT()('common.cancel'), 'Cancel')
  assert.equal(getT().plural('chat.new', 1), '1 new message')
  assert.equal(makeBasicTranslator('de').plural('chat.new', 2), '2 neue Nachrichten')
  assert.equal(makeBasicTranslator('xx')('common.cancel'), 'Cancel')
})
