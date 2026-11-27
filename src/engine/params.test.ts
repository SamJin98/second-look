import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { DEF, FULL, GROUPS, LOOKS, LOOK_AMT, OVERLAYS, RATIOS, fmtParam, isSplit } from './params'
import type { ParamKey } from './types'
import { clamp, signed } from './util'

const oracle = createRequire(import.meta.url)('../../legacy/oracle.cjs')

type OracleItem = [string, string?, number?, number?]
interface OracleGroup { title: string; fold?: boolean; items: OracleItem[] }

const KEYS = Object.keys(DEF) as ParamKey[]
const VALUES = [0, -0, 1, -1, 0.4, -0.4, 0.5, -0.5, 12.5, -12.5, 49, 50, -50, 99.6, 100, -100, 137, -140, 190, 210, 359.5, 360, 1e-7, -1e-7]

describe('util', () => {
  it('clamp matches the oracle, including reversed and equal bounds', () => {
    const vs = [-Infinity, -300, -100, -1, -0, 0, 0.5, 1, 100, 255, 300, Infinity]
    for (const v of vs) for (const a of [-100, 0, 1]) for (const b of [-1, 0, 100, 255]) {
      expect(Object.is(clamp(v, a, b), oracle.clamp(v, a, b))).toBe(true)
    }
    expect(clamp(NaN, 0, 1)).toBeNaN()
    expect(oracle.clamp(NaN, 0, 1)).toBeNaN()
  })

  it('signed matches the oracle', () => {
    for (const v of VALUES) {
      expect(signed(v)).toBe(oracle.signed(v))
      for (const d of [0, 1, 2, 3]) expect(signed(v, d)).toBe(oracle.signed(v, d))
    }
    expect(signed(-3)).toBe('−3')
    expect(signed(3)).toBe('+3')
    expect(signed(0)).toBe('0')
    expect(signed(-1.25, 1)).toBe(oracle.signed(-1.25, 1))
  })
})

describe('params tables', () => {
  it('DEF, LOOKS, LOOK_AMT, RATIOS, OVERLAYS and FULL equal the oracle', () => {
    expect(DEF).toStrictEqual(oracle.DEF)
    expect(Object.keys(DEF)).toStrictEqual(Object.keys(oracle.DEF))
    expect(LOOKS).toStrictEqual(oracle.LOOKS)
    expect(LOOKS.map((l) => Object.keys(l.p))).toStrictEqual(oracle.LOOKS.map((l: { p: object }) => Object.keys(l.p)))
    expect(LOOK_AMT).toBe(oracle.LOOK_AMT)
    expect(RATIOS).toStrictEqual(oracle.RATIOS)
    expect(Object.keys(RATIOS)).toStrictEqual(Object.keys(oracle.RATIOS))
    expect(OVERLAYS).toStrictEqual(oracle.OVERLAYS)
    expect(FULL).toStrictEqual(oracle.FULL)
  })

  it('every look only sets known sliders', () => {
    for (const l of LOOKS) for (const k of Object.keys(l.p)) expect(KEYS).toContain(k)
  })

  it('GROUPS covers exactly the keys of DEF, each once', () => {
    const keys = GROUPS.flatMap((g) => g.items.map((it) => it.key))
    expect(new Set(keys).size).toBe(keys.length)
    expect([...keys].sort()).toStrictEqual([...KEYS].sort())
  })

  it('GROUPS is the oracle tuples in SliderItem shape: same order, keys, track classes and ranges', () => {
    const og: OracleGroup[] = oracle.GROUPS
    expect(GROUPS.length).toBe(og.length)
    GROUPS.forEach((g, gi) => {
      const o = og[gi]
      expect(g.title).toBe(o.title)
      expect(!!g.fold).toBe(!!o.fold)
      expect(g.items.length).toBe(o.items.length)
      g.items.forEach((it, ii) => {
        const [k, cls, min, max] = o.items[ii]
        expect(it.key).toBe(k)
        expect(it.track ?? '').toBe(cls || '')
        expect(it.min ?? -100).toBe(min ?? -100)
        expect(it.max ?? 100).toBe(max ?? 100)
        expect('track' in it).toBe(!!cls)
        expect('min' in it).toBe(min != null)
        expect('max' in it).toBe(max != null)
      })
    })
    expect(GROUPS.map((g) => g.title)).toStrictEqual(['g.light', 'g.color', 'g.blues', 'g.sat', 'g.texture', 'g.split'])
  })

  it('every default lies inside its slider range', () => {
    for (const g of GROUPS) for (const it of g.items) {
      expect(DEF[it.key]).toBeGreaterThanOrEqual(it.min ?? -100)
      expect(DEF[it.key]).toBeLessThanOrEqual(it.max ?? 100)
    }
  })
})

describe('isSplit', () => {
  it('matches the oracle for every key and for near misses', () => {
    const odd = ['', 'sh', 'hi', 'shHueX', 'xshHue', 'shhue', 'hiamt', 'shAmt ', 'shT', 'hiT', 'lookAmt', 'ShHue']
    for (const k of [...KEYS, ...odd]) expect(isSplit(k)).toBe(oracle.isSplit(k))
    expect(KEYS.filter(isSplit)).toStrictEqual(['shHue', 'shAmt', 'hiHue', 'hiAmt'])
  })
})

describe('fmtParam', () => {
  it('matches the oracle for every key over ordinary and extreme values', () => {
    for (const k of KEYS) for (const v of VALUES) expect(fmtParam(k, v)).toBe(oracle.fmtParam(k, v))
  })

  it('formats exposure in EV, split hues in degrees and the rest signed', () => {
    expect(fmtParam('exposure', 50)).toBe('+1.00 EV')
    expect(fmtParam('exposure', -25)).toBe('−0.50 EV')
    expect(fmtParam('exposure', 0)).toBe('0.00 EV')
    expect(fmtParam('shHue', 209.6)).toBe('210°')
    expect(fmtParam('hiHue', 40)).toBe('40°')
    expect(fmtParam('contrast', -14)).toBe('−14')
    expect(fmtParam('shAmt', 24)).toBe('+24')
  })
})
