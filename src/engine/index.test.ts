import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import * as engine from './index'
import type { Analysis, PhotoState } from './index'

type Engine = typeof engine
const oracle: Record<string, unknown> & Pick<
  Engine,
  'analyzePixels' | 'initPhotoFrom' | 'setFixes' | 'finalParams' | 'buildLUTs' | 'blurLuma' | 'process' | 'suggestCrops' | 'scoreCrop' | 'outSize' | 'anKeyOf'
> = createRequire(import.meta.url)('../../legacy/oracle.cjs')

function lcg(seed: number): () => number {
  let s = seed >>> 0
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}

/** '' when equal all the way down (Object.is on numbers, same typed-array kind, same key order), else the first differing path. */
function firstDiff(a: unknown, b: unknown, path = '$'): string {
  if (Object.is(a, b)) return ''
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return `${path}: ${String(a)} vs ${String(b)}`
  if (ArrayBuffer.isView(a) || ArrayBuffer.isView(b)) {
    const na = Object.prototype.toString.call(a), nb = Object.prototype.toString.call(b)
    if (na !== nb) return `${path}: ${na} vs ${nb}`
    const x = a as unknown as ArrayLike<number>, y = b as unknown as ArrayLike<number>
    if (x.length !== y.length) return `${path}.length: ${x.length} vs ${y.length}`
    for (let i = 0; i < x.length; i++) if (!Object.is(x[i], y[i])) return `${path}[${i}]: ${x[i]} vs ${y[i]}`
    return ''
  }
  if (Array.isArray(a) !== Array.isArray(b)) return `${path}: array vs object`
  const ka = Object.keys(a), kb = Object.keys(b)
  if (ka.join() !== kb.join()) return `${path}: keys [${ka}] vs [${kb}]`
  for (const k of ka) {
    const d = firstDiff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`)
    if (d) return d
  }
  return ''
}

describe('the public API', () => {
  it('has everything the original exposed, under the same names', () => {
    const missing = Object.keys(oracle).filter((name) => !(name in engine))
    expect(missing).toEqual([])
    for (const name of Object.keys(oracle)) expect(typeof (engine as Record<string, unknown>)[name], name).toBe(typeof oracle[name])
  })

  it('adds only what the split into modules needs', () => {
    const extra = Object.keys(engine).filter((name) => !(name in oracle)).sort()
    expect(extra).toEqual(['drawGeom', 'getMaxPx'])
  })
})

/* ---------- the whole chain, through the index only ---------- */

type RGB = [number, number, number]
const W = 320, H = 214

function frame(fn: (x: number, y: number) => RGB): Uint8ClampedArray {
  const d = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = fn(x, y), i = (y * W + x) * 4
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255
  }
  return d
}

const SCENES: Record<string, () => Uint8ClampedArray> = {
  /* dark, flat and too cool, with a tilted waterline and a small bright figure: plenty to fix */
  'dull lake': () => {
    const rnd = lcg(11)
    return frame((x, y) => {
      const n = (rnd() - 0.5) * 8, line = 96 + (x - W / 2) * Math.tan(3 * Math.PI / 180)
      if (Math.hypot(x - 210, y - 150) < 13) return [150 + n, 120 + n, 70 + n]
      return y < line ? [58 + n, 74 + n, 104 + n + y * 0.1] : [22 + n, 44 + n, 66 + n]
    })
  },
  /* a bright, washed-out beach: the fixes that are offered but not recommended */
  'bright sand': () => {
    const rnd = lcg(12)
    return frame((x, y) => {
      const n = (rnd() - 0.5) * 10
      return y < 80 ? [226 + n, 234 + n, 252] : [238 + n, 226 + n, 196 + n - x * 0.05]
    })
  },
  'noise': () => { const rnd = lcg(13); return frame(() => [rnd() * 255, rnd() * 255, rnd() * 255]) },
  'black': () => frame(() => [0, 0, 0]),
}

const newPhoto = (id: number): PhotoState => ({
  id, w: 3000, h: 2006, angle: 0, crop: { x: 0, y: 0, w: 1, h: 1 }, aspect: 'free', subj: null,
  adjust: { ...engine.DEF }, look: 'none', lookAmt: engine.LOOK_AMT, fix: {}, base: null, an: null, anKey: '',
})

function luma(d: Uint8ClampedArray): Float32Array {
  const l = new Float32Array(W * H)
  for (let i = 0, j = 0; j < l.length; i += 4, j++) l[j] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]
  return l
}

/** measure, take every recommended fix and the suggested style, add clarity by hand, render */
function run(api: Pick<Engine, 'analyzePixels' | 'initPhotoFrom' | 'setFixes' | 'finalParams' | 'buildLUTs' | 'blurLuma' | 'process' | 'scoreCrop' | 'outSize' | 'anKeyOf'>, d: Uint8ClampedArray) {
  const ph = newPhoto(5)
  const an: Analysis = api.analyzePixels(d, W, H, ph)
  api.initPhotoFrom(ph, an)
  const untouched = structuredClone({ ...ph, base: null, an: null })
  api.setFixes(ph, true)
  ph.look = ph.base ? ph.base.look : 'none'
  ph.adjust.clarity = 30
  ph.crop = an.crops[0].rect
  const P = api.finalParams(ph), out = new Uint8ClampedArray(d.length)
  api.process(d, out, W, H, 0, H, P, api.buildLUTs(P), api.blurLuma(luma(d), W, H))
  return { ph, an, untouched, P, out, score: api.scoreCrop(an, ph.crop), size: api.outSize(ph.w, ph.h, ph.angle, ph.crop), key: api.anKeyOf(ph) }
}

describe('measure, fix, style and render in one go', () => {
  for (const name of Object.keys(SCENES)) {
    it(`${name}: every stage matches the original`, () => {
      const d = SCENES[name](), keep = d.slice()
      const a = run(engine, d), b = run(oracle, d)
      expect(firstDiff(a, b)).toBe('')
      expect(firstDiff(d, keep)).toBe('')
    })
  }

  it('the scenes exercise the chain: fixes switched on, a style chosen, pixels changed', () => {
    const d = SCENES['dull lake'](), r = run(engine, d)
    const on = Object.keys(r.ph.fix).filter((k) => r.ph.fix[k as keyof typeof r.ph.fix])
    expect(on).toContain('brighten')
    expect(on.length).toBeGreaterThanOrEqual(2)
    expect(r.ph.angle).not.toBe(0)
    expect(r.ph.look).not.toBe('none')
    expect(r.an.subject.box).not.toBeNull()
    let changed = 0
    for (let i = 0; i < d.length; i++) if (d[i] !== r.out[i]) changed++
    expect(changed).toBeGreaterThan(d.length / 2)
    expect(run(engine, SCENES.black()).ph.fix).toEqual({})
  })
})
