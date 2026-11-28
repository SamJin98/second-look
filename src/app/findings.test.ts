import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { anKeyOf, setFixes } from '@/engine'
import type { PhotoState } from '@/engine'
import { STRINGS } from '@/i18n'
import type { Lang } from '@/i18n'
import html from '../../legacy/index.html?raw'
import { buildFindings, fixText } from './findings'
import type { Finding } from './findings'
import { SCENES, fakePhoto } from './fixtures'
import type { SceneName } from './fixtures'

/* The original buildFindings and renderDiag's bookkeeping, taken from the legacy page and run on the legacy engine. */
const oracle = createRequire(import.meta.url)('../../legacy/oracle.cjs')
const strFrom = html.indexOf('const STR = {'), strTo = html.indexOf('\n};\n', strFrom)
const STR = new Function(html.slice(strFrom, strTo + 4) + 'return STR;')() as Record<string, Record<string, string>>
const from = html.indexOf('const fixText = (f) =>'), to = html.indexOf('function renderDiag()', from)
const legacy = new Function('o', 'STR', 'lang', `
  const { signed, fmtParam, anKeyOf, scoreCrop, fixOn, needsFix } = o
  const tr = (k, v) => { let s = STR[lang][k] ?? STR.en[k] ?? k; if (v) for (const n in v) s = s.replace('{' + n + '}', v[n]); return s; };
  const pct = (v) => Math.round(v * 100) + '%';
  ${html.slice(from, to)}
  return (ph) => {
    let n = 0, todo = 0
    const rows = buildFindings(ph).map((r) => {
      const sw = !!(r.fix || r.look), on = r.fix ? fixOn(ph, r.fix) : r.look ? ph.look === r.look : false;
      if (r.fix && on) n++; else if (r.fix && needsFix(ph, r.fix)) todo++;
      const tag = r.fix ? (on ? 'tag.fixed' : needsFix(ph, r.fix) ? 'tag.tip' : 'tag.opt') : r.look ? (on ? 'tag.on' : 'tag.opt') : r.tip ? 'tag.tip' : r.go || r.na ? null : 'tag.ok';
      return { title: r.title, dot: sw ? (on ? 'ok' : r.warn ? 'warn' : 'tip') : r.tip ? 'tip' : r.na ? 'na' : 'ok', tag, msg: r.msg, fixText: r.fix ? fixText(r.fix) : null, control: sw ? (r.fix ? 'fix' : 'look') : r.go ? 'go' : null, on }
    })
    return { rows, lead: todo ? tr(todo === 1 ? 'lead.todo1' : 'lead.todo', { n: todo }) : tr(n ? 'lead.n' : 'lead.none', { n }), button: !todo && !n ? null : todo ? 'fixAll' : 'undoAll' }
  }
`) as (o: unknown, str: unknown, lang: Lang) => (ph: PhotoState) => { rows: Partial<Finding>[]; lead: string; button: string | null }

const view = (ph: PhotoState, lang: Lang) => {
  const f = buildFindings(ph, lang)
  return { rows: f.rows.map((r) => ({ title: r.title, dot: r.dot, tag: r.tag, msg: r.msg, fixText: r.fixText, control: r.control, on: r.on })), lead: f.lead, button: f.button }
}
const row = (ph: PhotoState, title: Finding['title'], lang: Lang = 'en'): Finding => {
  const r = buildFindings(ph, lang).rows.find((x) => x.title === title)
  if (!r) throw new Error('no row ' + title)
  return r
}
const scenes = Object.keys(SCENES) as SceneName[]

describe('buildFindings matches the original Diagnose tab', () => {
  it('found the original code', () => {
    expect(from).toBeGreaterThan(0)
    expect(to).toBeGreaterThan(from)
  })
  for (const lang of ['en', 'zh'] as const) for (const name of scenes) {
    it(`${name} (${lang}): untouched, every switch on, a style chosen, straightened and cropped`, () => {
      const old = legacy(oracle, STR, lang)
      const ph = fakePhoto(name)
      expect(view(ph, lang)).toEqual(old(ph))
      setFixes(ph, true)
      expect(view(ph, lang)).toEqual(old(ph))
      for (const f of ph.base!.fixes) if (f.id !== 'level') ph.fix[f.id] = true
      ph.look = ph.base!.look
      expect(view(ph, lang)).toEqual(old(ph))
      ph.crop = { x: 0.1, y: 0.2, w: 0.6, h: 0.5 }
      expect(view(ph, lang)).toEqual(old(ph))
      ph.angle = 1.3 // the analysis is now stale, so the composition row goes
      expect(view(ph, lang)).toEqual(old(ph))
      expect(buildFindings(ph, lang).rows.some((r) => r.title === 'f.comp')).toBe(false)
    })
  }
})

describe('rows', () => {
  it('nothing is fixed on a fresh photo: every recommended fix is a suggestion with its switch off', () => {
    const ph = fakePhoto('dullLake'), f = buildFindings(ph, 'en')
    expect(f.fixed).toBe(0)
    expect(f.todo).toBeGreaterThanOrEqual(3)
    expect(f.lead).toBe(`${f.todo} things to improve`)
    expect(f.button).toBe('fixAll')
    expect(row(ph, 'f.exposure')).toMatchObject({ state: 'suggestion', control: 'fix', on: false, tag: 'tag.tip', dot: 'tip' })
    expect(row(ph, 'f.exposure').fixText).toMatch(/^Exposure \+\d\.\d\d EV$/)
    expect(row(ph, 'f.horizon')).toMatchObject({ state: 'suggestion', control: 'fix' })
    expect(row(ph, 'f.horizon').fixText).toMatch(/^Straighten [+−]\d\.\d°$/)
    expect(row(ph, 'f.style')).toMatchObject({ state: 'optional', control: 'look', on: false, tag: 'tag.opt', look: ph.base!.look })
    expect(row(ph, 'f.comp')).toMatchObject({ control: 'go', fixText: null })
  })
  it('Fix all turns suggestions into fixed rows and the button into Undo all', () => {
    const ph = fakePhoto('dullLake'), before = buildFindings(ph, 'en')
    setFixes(ph, true)
    ph.anKey = anKeyOf(ph)
    const f = buildFindings(ph, 'en')
    expect(f.todo).toBe(0)
    expect(f.fixed).toBeGreaterThanOrEqual(before.todo)
    expect(f.lead).toBe(`${f.fixed} fixed`)
    expect(f.button).toBe('undoAll')
    for (const r of f.rows.filter((x) => x.control === 'fix' && x.on)) expect(r).toMatchObject({ state: 'fixed', tag: 'tag.fixed', dot: 'ok' })
  })
  it('optional fixes stay out of the count and say why', () => {
    const ph = fakePhoto('brightSand'), exp = row(ph, 'f.exposure')
    expect(exp).toMatchObject({ state: 'optional', control: 'fix', on: false, tag: 'tag.opt' })
    expect(exp.msg).toContain('Fix all leaves this out')
    setFixes(ph, true)
    expect(row(ph, 'f.exposure').on).toBe(false)
    ph.fix.darken = true
    expect(row(ph, 'f.exposure')).toMatchObject({ state: 'fixed', on: true })
  })
  it('rows without a control are fine, or not applicable when nothing can be judged', () => {
    const ph = fakePhoto('dullLake')
    expect(row(ph, 'f.color')).toMatchObject({ state: 'fine', control: null, tag: 'tag.ok', dot: 'ok', fixText: null })
    expect(row(ph, 'f.comp')).toMatchObject({ state: 'suggestion', control: 'go', tag: 'tag.tip', dot: 'tip' })
    expect(row(fakePhoto('gray'), 'f.comp')).toMatchObject({ state: 'fine', control: 'go', tag: null, dot: 'ok' })
    const blank = fakePhoto('black')
    expect(row(blank, 'f.wb')).toMatchObject({ state: 'na', tag: null, dot: 'na' })
    expect(row(blank, 'f.horizon')).toMatchObject({ state: 'na', tag: null })
    expect(buildFindings(blank, 'en')).toMatchObject({ lead: 'Nothing to fix', button: null, fixed: 0, todo: 0 })
  })
  it('a sunset keeps its warmth', () => {
    const ph = fakePhoto('sunset')
    expect(row(ph, 'f.wb')).toMatchObject({ state: 'fine', control: null })
    expect(row(ph, 'f.wb').msg).toBe(STRINGS.en['m.sunset'])
    expect(row(ph, 'f.style').look).toBe('golden')
  })
  it('one thing to improve has its own wording', () => {
    const ph = fakePhoto('gray')
    expect(buildFindings(ph, 'en')).toMatchObject({ todo: 1, lead: '1 thing to improve', button: 'fixAll' })
    expect(buildFindings(ph, 'zh').lead).toBe('发现 1 处可以改进')
    expect(buildFindings(fakePhoto('sunset'), 'zh').lead).toBe('发现 3 处可以改进')
  })
  it('has no rows before a photo is measured', () => {
    const ph = { ...fakePhoto('gray'), base: null }
    expect(buildFindings(ph, 'en')).toMatchObject({ rows: [], button: null })
  })
  it('fixText lists each slider the fix moves, in the language', () => {
    expect(fixText('en', { id: 'haze', on: true, p: { whites: 70, blacks: -39, contrast: 13 } })).toBe('Whites +70　Blacks −39　Contrast +13')
    expect(fixText('zh', { id: 'brighten', on: true, p: { exposure: 75 } })).toBe('曝光 +1.50 EV')
    expect(fixText('en', { id: 'level', on: true, angle: -1.2 })).toBe('Straighten −1.2°')
    expect(fixText('zh', { id: 'level', on: true, angle: 0.5 })).toBe('拉直 +0.5°')
  })
})
