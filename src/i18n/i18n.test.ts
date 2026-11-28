import { describe, expect, it } from 'vitest'
import { STRINGS, detectLang, tr } from './index'
import type { Key } from './index'
import { en, zh } from './strings'
import { enExtra, zhExtra } from './extra'
import html from '../../legacy/index.html?raw'

/* The original tables and lookup, taken from the legacy page itself. */
const from = html.indexOf('const STR = {'), to = html.indexOf('\n};\n', from)
const STR = new Function(html.slice(from, to + 4) + 'return STR;')() as Record<string, Record<string, string>>
function legacyTr(lang: string, k: string, v?: Record<string, string | number>): string {
  let s = STR[lang][k] ?? STR.en[k] ?? k
  if (v) for (const n in v) s = s.replace('{' + n + '}', v[n] as string)
  return s
}
function legacyLang(saved: string | null, navLang: string | undefined): string {
  let lang = saved || ((navLang || '').toLowerCase().startsWith('zh') ? 'zh' : 'en')
  if (!STR[lang]) lang = 'en'
  return lang
}

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
const keys = Object.keys(zh) as (keyof typeof zh)[]

describe('string tables', () => {
  it('found the original tables', () => {
    expect(from).toBeGreaterThan(0)
    expect(Object.keys(STR)).toEqual(['zh', 'en'])
    expect(Object.keys(STR.zh).length).toBeGreaterThan(150)
  })
  it('are the original text, character for character and in the same order', () => {
    expect(Object.entries(zh)).toEqual(Object.entries(STR.zh))
    expect(Object.entries(en)).toEqual(Object.entries(STR.en))
  })
  it('have exactly the same keys', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort())
    expect(new Set(keys).size).toBe(keys.length)
  })
  it('have no empty text', () => {
    for (const k of keys) {
      expect(zh[k].length, k).toBeGreaterThan(0)
      expect(en[k].length, k).toBeGreaterThan(0)
    }
  })
  it('use the same placeholders for the same key in both languages', () => {
    for (const k of keys) expect(placeholders(en[k]), k).toEqual(placeholders(zh[k]))
  })
  it('never repeat a placeholder within one string, since only the first would be filled', () => {
    for (const k of keys) for (const s of [zh[k], en[k]]) expect(new Set(placeholders(s)).size, k).toBe(placeholders(s).length)
  })
  it('are exposed by language, with the new text after the original', () => {
    expect(STRINGS.zh).toEqual({ ...zh, ...zhExtra })
    expect(STRINGS.en).toEqual({ ...en, ...enExtra })
    expect(Object.keys(STRINGS.zh).slice(0, keys.length)).toEqual(keys)
    expect(Object.keys(STRINGS)).toEqual(['zh', 'en'])
  })
  it('add new text in both languages without replacing any original key', () => {
    const extra = Object.keys(zhExtra) as (keyof typeof zhExtra)[]
    expect(Object.keys(enExtra).sort()).toEqual([...extra].sort())
    for (const k of extra) {
      expect(keys as string[], k).not.toContain(k)
      expect(zhExtra[k].length, k).toBeGreaterThan(0)
      expect(enExtra[k].length, k).toBeGreaterThan(0)
      expect(placeholders(enExtra[k]), k).toEqual(placeholders(zhExtra[k]))
      expect(tr('zh', k)).toBe(zhExtra[k])
      expect(tr('en', k)).toBe(enExtra[k])
    }
  })
})

describe('tr', () => {
  it('returns the text of the language', () => {
    expect(tr('zh', 'save')).toBe('保存')
    expect(tr('en', 'save')).toBe('Save')
    expect(tr('zh', 'tab.diag')).toBe('诊断')
    expect(tr('en', 'a.lang')).toBe('切换到中文')
    expect(tr('zh', 'a.lang')).toBe('Switch to English')
  })
  it('fills placeholders with strings and numbers', () => {
    expect(tr('en', 'busy', { p: 42 })).toBe('Working 42%')
    expect(tr('zh', 'busy', { p: 42 })).toBe('处理中 42%')
    expect(tr('en', 'busyN', { i: 2, n: 7 })).toBe('Working 2 / 7')
    expect(tr('zh', 't.reading', { i: 2, n: 7 })).toBe('正在读取 2 / 7')
    expect(tr('en', 'm.try', { name: 'Golden hour' })).toBe('. Try "Golden hour".')
    expect(tr('zh', 'm.try', { name: '金色时刻' })).toBe('，试试「金色时刻」。')
    expect(tr('en', 'm.haze', { lo: '12%', hi: '80%' })).toBe('Flat and gray: darkest 12%, brightest 80%. Stretching both ends clears it.')
    expect(tr('en', 'lead.todo', { n: 0 })).toBe('0 things to improve')
  })
  it('leaves unfilled placeholders and ignores unknown variables', () => {
    expect(tr('en', 'busyN', { i: 3 })).toBe('Working 3 / {n}')
    expect(tr('en', 'busy')).toBe('Working {p}%')
    expect(tr('en', 'busy', {})).toBe('Working {p}%')
    expect(tr('en', 'save', { p: 1, zzz: 'x' })).toBe('Save')
  })
  it('falls back to English, then to the key', () => {
    expect(tr('en', 'nope' as Key)).toBe('nope')
    expect(tr('zh', 'no.such.key' as Key)).toBe('no.such.key')
    expect(tr('zh', 'no.such {x}' as Key, { x: 1 })).toBe('no.such 1')
    const table = STRINGS.zh
    try {
      STRINGS.zh = { ...zh, save: undefined, busy: undefined } as unknown as Record<Key, string>
      expect(tr('zh', 'save')).toBe('Save')
      expect(tr('zh', 'busy', { p: 5 })).toBe('Working 5%')
      expect(tr('zh', 'close')).toBe('关闭')
    } finally {
      STRINGS.zh = table
    }
    expect(tr('zh', 'save')).toBe('保存')
  })
  it('treats the value as a String.replace replacement, as the original did', () => {
    for (const v of ['$&', '$$', "$'", '$`', '{p}', '{n}', '']) {
      expect(tr('en', 'busy', { p: v })).toBe(legacyTr('en', 'busy', { p: v }))
      expect(tr('zh', 'busyN', { i: v, n: 3 })).toBe(legacyTr('zh', 'busyN', { i: v, n: 3 }))
    }
    expect(tr('en', 'busy', { p: '$&' })).toBe('Working {p}%')
    expect(tr('en', 'busyN', { i: '{n}', n: 5 })).toBe('Working 5 / {n}') // variables are applied in order, to the running text
  })
  it('matches the original for every key in both languages', () => {
    let s = 12345
    const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
    for (const lang of ['zh', 'en'] as const) for (const k of keys) {
      expect(tr(lang, k)).toBe(legacyTr(lang, k))
      const vars: Record<string, string | number> = {}
      for (const n of placeholders(en[k])) vars[n] = rnd() < 0.5 ? Math.round(rnd() * 1000) / 10 : 'v' + Math.floor(rnd() * 100) + '%'
      const out = tr(lang, k, vars)
      expect(out).toBe(legacyTr(lang, k, vars))
      expect(out).not.toMatch(/\{\w+\}/)
    }
  })
})

describe('detectLang', () => {
  it('lets a saved language win', () => {
    expect(detectLang('zh', 'en-US')).toBe('zh')
    expect(detectLang('en', 'zh-CN')).toBe('en')
    expect(detectLang('zh', undefined)).toBe('zh')
    expect(detectLang('en', undefined)).toBe('en')
  })
  it('otherwise picks Chinese when the browser language starts with zh', () => {
    for (const l of ['zh', 'zh-CN', 'zh-TW', 'zh-Hant-HK', 'ZH-cn', 'Zh']) expect(detectLang(null, l), l).toBe('zh')
    expect(detectLang('', 'zh-CN')).toBe('zh')
  })
  it('otherwise picks English', () => {
    for (const l of ['en', 'en-US', 'fr-FR', 'ja', 'de', 'x-zh', ' zh', '']) expect(detectLang(null, l), l).toBe('en')
    expect(detectLang(null, undefined)).toBe('en')
    expect(detectLang('', undefined)).toBe('en')
  })
  it('turns a saved value that is not a language into English, whatever the browser says', () => {
    expect(detectLang('fr', 'zh-CN')).toBe('en')
    expect(detectLang('ZH', 'zh-CN')).toBe('en')
    expect(detectLang('zh-CN', 'zh-CN')).toBe('en')
  })
  it('matches the original choice', () => {
    for (const saved of [null, '', 'zh', 'en', 'fr', 'ZH', 'zh-CN', 'english']) for (const nav of [undefined, '', 'zh', 'zh-CN', 'ZH-TW', 'en', 'en-GB', 'ja-JP', 'fr']) {
      expect(detectLang(saved, nav), `${saved} / ${nav}`).toBe(legacyLang(saved, nav))
    }
  })
})
