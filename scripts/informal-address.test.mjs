// The German and Spanish in this app say du and tú, never Sie and usted.
//
// Run: node --test scripts/informal-address.test.mjs

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

// ── The detector ─────────────────────────────────────────────────────────────
// This app says "du" in German and "tú" in Spanish (James, 2026-12-23). The
// detector finds the formal forms that cannot mean anything else:
//
// - German: a capital Sie/Ihr…/Ihnen inside a sentence (lower case there would
//   be she/they/her/their), one that opens a sentence with a verb a "they"
//   sentence here never uses ("Sie können"), and any Ihr… that opens one. The
//   few real "their" sentences are on the allow list.
// - Spanish: usted, the usted imperatives at the start of a clause ("Elija",
//   "o seleccione"), and their forms with a pronoun ("Guárdelo").
//
// It cannot see a formal "puede", "su" or "le" in Spanish: those also mean
// he/she/it/their, so they still need reading.

const DE_VERBS = 'können|müssen|dürfen|sollten|möchten|wollen|haben|brauchen|sehen|finden|erhalten|bekommen|wählen'
const DE = [
  // Mid-sentence: something other than sentence-ending punctuation before it.
  /(?:(?<![.!?:][*“»’]*)[\p{L}\p{N},;%)*“»’]\s+|[–—]\s+|[(/])[*„«]*(?:Sie|Ihr(?:e[nmrs]?)?|Ihnen)(?!\p{L})/gu,
  new RegExp(`(?<!\\p{L})Sie (?:${DE_VERBS})(?!\\p{L})`, 'gu'),
  /(?<!\p{L})(?:Ihr(?:e[nmrs]?)?|Ihnen)(?!\p{L})/gu,
]

const ES_IMPERATIVES =
  'abra|active|actualice|añada|apunte|arrastre|borre|busque|cambie|cierre|compruebe|comparta|conecte|confirme|consulte|continúe|copie|cree|deje|desactive|descargue|desconfíe|deslice|elija|elimine|envíe|escanee|escriba|espere|exporte|genere|guarde|haga|imprima|inicie|instale|introduzca|lea|lleve|mantenga|marque|mire|muestre|ofrezca|olvide|pegue|permita|pida|ponga|proponga|pruebe|pulse|quite|respete|revise|seleccione|toque|use|utilice|vaya|vea|vuelva'
const ES_WITH_PRONOUN =
  'ábra|actíve|actualíce|añáda|asegúre|bórre|búsque|cámbie|ciérre|compárta|compruébe|conécte|confírme|consérve|consúlte|cópie|dé|déje|desactíve|descárgue|deslíce|deténga|elíja|elimíne|envíe|escanée|escríba|expórte|fíje|guárde|hága|inície|inténte|introdúzca|léa|lléve|márque|manténga|muéstre|pégue|permíta|pída|pónga|pruébe|púlse|quíte|revíse|seleccióne|sincroníce|suélte|tóque|tráte|úse|utilíce|vuélva'
const ES = [
  /(?<!\p{L})usted(?:es)?(?!\p{L})/giu,
  // The start of a clause. "que", "para que" or "cuando" before it would make
  // it an ordinary subjunctive, so only these openings count.
  // Alone on its line it is a noun ("## Cierre").
  new RegExp(`(?:^|[.:;!?)] |, |[(¡«"'\`]|\\*\\*|[—–] |^\\s*(?:[-*]|#+|\\d+\\.) |, (?:o|y|e) |(?<=\\p{L}) (?:o|y luego|y después) |(?:así que|pero|luego|después) )(?:no )?(?:${ES_IMPERATIVES})(?![\\p{L}_]|\\s*$)`, 'giu'),
  // Guárdelo, introdúzcala, inténtelo, deténgase…
  new RegExp(`(?<!\\p{L})(?:${ES_WITH_PRONOUN})(?:me|l[aeo]s?|se)(?:l[ao]s?)?(?!\\p{L})`, 'giu'),
]

const RULES = { de: DE, es: ES }

/** The formal address in one string, each with a little of what is around it. */
function formalAddress(text, lang) {
  const found = []
  for (const line of text.split(/\\n|\n/)) {
    for (const rule of RULES[lang]) {
      for (const m of line.matchAll(rule)) {
        found.push(line.slice(Math.max(0, m.index - 20), m.index + m[0].length + 40).trim())
      }
    }
  }
  return found
}

/** A source file without its comment lines, which may well name the old forms. */
const read = (path) => readFileSync(join(ROOT, path), 'utf8').split('\n').filter((l) => !/^\s*(?:\/\/|\/?\*(?!\*))/.test(l)).join('\n')

/**
 * One language's entry in a file that holds every language: from its key
 * (`es: {`, `"es" -> …`, `case "es": …`) to the next language's.
 */
function entry(text, lang) {
  const key = (code) => new RegExp(`^\\s*(?:case )?["']?(?:${code})["']?\\s*(?:->|=>|:)`)
  const next = key('en|en-gb|fr|es|it|de|tr|pt-BR|pt-PT|pt|default|else')
  const mine = key(lang)
  const out = []
  let inside = false
  for (const line of text.split('\n')) {
    if (mine.test(line)) inside = true
    else if (inside && (next.test(line) || /^\s*else\b/.test(line))) inside = false
    if (inside) out.push(line)
  }
  return out.join('\n')
}

// ── What it reads ────────────────────────────────────────────────────────────

const sources = (lang) => [
  [`src/knowledge/${lang}.ts`, read(`src/knowledge/${lang}.ts`)],
  [`src/i18n/${lang}.ts`, read(`src/i18n/${lang}.ts`)],
  ...['joinCopy', 'noCompanyCopy', 'recordingCopy'].map((f) => [`src/lib/${f}.ts`, entry(read(`src/lib/${f}.ts`), lang)]),
]

// Real exceptions, each with the reason. Match on enough of the sentence that
// a new formal one cannot hide behind it.
const ALLOWED = {
  de: ['Ihr Link geht mit'], // the recording's own link
  es: [],
}

const formalIn = (lang) =>
  sources(lang).flatMap(([path, text]) =>
    formalAddress(text, lang)
      .filter((hit) => !ALLOWED[lang].some((ok) => hit.includes(ok)))
      .map((hit) => `${path}: ${hit}`),
  )

const PLANTED = {
  de: ['Wählen Sie eine Datei.', 'Wo Ihr Gerät steht', 'Sie können das ändern.', 'Das gehört Ihnen.', 'Ihre Daten bleiben hier.'],
  es: ['Elija un archivo.', 'Abra la app y seleccione uno.', 'Guárdelo aquí.', 'Lo decide usted.', 'No comparta el enlace.', '## Pruebe antes de imprimir'],
}
const FINE = {
  de: ['Die Datei ist klein. Sie braucht eine Spalte.', 'Prüfe sie und ihren Namen.', '**Die PIN.** Sie wird nie gesendet.', 'Du bist dran.'],
  es: ['Elige un archivo.', 'Guárdalo aquí y ábrelo luego.', 'para que nadie abra el enlace', 'Su PIN está en su ventana.', 'Escríbela otra vez', '## Cierre'],
}

for (const lang of ['de', 'es']) {
  test(`${lang} never uses the formal address`, () => {
    assert.ok(sources(lang).every(([, text]) => text.length > 0), 'a file or a language entry came back empty')
    assert.deepEqual(formalIn(lang), [])
  })

  test(`${lang}: a planted formal sentence is caught, an ordinary one is not`, () => {
    for (const s of PLANTED[lang]) assert.notDeepEqual(formalAddress(s, lang), [], s)
    for (const s of FINE[lang]) assert.deepEqual(formalAddress(s, lang), [], s)
  })
}
