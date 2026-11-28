import { enExtra, zhExtra } from './extra'
import { en, zh } from './strings'

export type Lang = 'zh' | 'en'
export type Key = keyof typeof zh | keyof typeof zhExtra

export const STRINGS: Record<Lang, Record<Key, string>> = { zh: { ...zh, ...zhExtra }, en: { ...en, ...enExtra } }

/* Only the first occurrence of each {name} is replaced, and the value goes through String.replace
   as a replacement string, as in the original page. */
export function tr(lang: Lang, key: Key, vars?: Record<string, string | number>): string {
  let s: string = STRINGS[lang][key] ?? STRINGS.en[key] ?? key
  if (vars) for (const n in vars) s = s.replace('{' + n + '}', String(vars[n]))
  return s
}

/* A saved choice wins. A saved value that is not a language falls back to English, not to the browser's language. */
export function detectLang(saved: string | null, navigatorLanguage: string | undefined): Lang {
  const lang = saved || ((navigatorLanguage || '').toLowerCase().startsWith('zh') ? 'zh' : 'en')
  return lang === 'zh' || lang === 'en' ? lang : 'en'
}
