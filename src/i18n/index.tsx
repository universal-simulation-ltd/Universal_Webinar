/* eslint-disable react-refresh/only-export-components -- the translator hooks belong with I18nRoot */
// The app's own translations, the same setup as Universal Painter’s src/i18n.
// The language is the SDK's (`useLanguage()`): the suite's, or this app's own
// from Tune this app. English (`en.ts`) is the source and defines the keys.
// Keys are `<namespace>.<key>`, placeholders `{name}`, plurals `_one`/`_other`.
import { Fragment, useMemo, type ReactNode } from 'react'
import { useLanguage } from '@unisim/sdk'
import { fill, lookup, makeBasicTranslator, registerLanguages, setActiveLanguage, type BasicTranslator, type MessageKey, type Vars } from './runtime.ts'
import { TRANSLATIONS } from './languages.ts'

registerLanguages(TRANSLATIONS)

export interface Translator extends BasicTranslator {
  /** A sentence with React nodes in it, so a translator can move them. */
  rich(key: MessageKey, nodes: Record<string, ReactNode>, vars?: Vars): ReactNode
}

export function makeTranslator(lang: string): Translator {
  const t = makeBasicTranslator(lang) as Translator
  t.rich = (key, nodes, vars) =>
    fill(lookup(lang, key), vars)
      .split(/(\{\w+\})/)
      .map((part, i) => {
        const m = /^\{(\w+)\}$/.exec(part)
        return <Fragment key={i}>{m && m[1] in nodes ? nodes[m[1]] : part}</Fragment>
      })
  return t
}

/** The translator for a component. Re-renders when the language changes. */
export function useT(): Translator {
  const { language } = useLanguage()
  return useMemo(() => makeTranslator(language), [language])
}

/**
 * Mount once, just inside <UniversalProvider>: keeps `getT()` and `<html lang>`
 * on the suite language. Set during render, so children rendered in this same
 * pass already see it.
 */
export function I18nRoot({ children }: { children: ReactNode }) {
  const { language } = useLanguage()
  setActiveLanguage(language)
  if (typeof document !== 'undefined' && document.documentElement.lang !== language) {
    document.documentElement.lang = language
  }
  return <>{children}</>
}
