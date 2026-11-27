import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { LIN, band, blurLuma, boxBlur, buildLUTs, hueRgb, process, tintSum, toSrgb, toneCurve, wbGains } from './color'
import { DEF } from './params'
import type { BlurMap, ParamKey, Params, RenderParams } from './types'

const oracle = createRequire(import.meta.url)('../../legacy/oracle.cjs')

function lcg(seed: number): () => number {
  let s = seed >>> 0
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}

/** '' when the two sequences are identical element for element (NaN equals NaN, +0 differs from -0). */
function diff(a: ArrayLike<number>, b: ArrayLike<number>): string {
  if (a.length !== b.length) return `length ${a.length} vs ${b.length}`
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return `[${i}] ${a[i]} vs ${b[i]}`
  return ''
}

const KEYS = Object.keys(DEF) as ParamKey[]
const RANGE: Partial<Record<ParamKey, [number, number]>> = { fade: [0, 100], vignette: [0, 100], shHue: [0, 360], shAmt: [0, 100], hiHue: [0, 360], hiAmt: [0, 100] }

const FULL_ON: RenderParams = {
  ...DEF,
  exposure: 12, contrast: 18, highlights: -30, shadows: 25, whites: 10, blacks: -12, temp: 15, tint: -8,
  vibrance: 35, saturation: 12, aquaSat: 30, aquaHue: 40, aquaLum: -34, greenSat: -20, warmSat: 24,
  clarity: 60, fade: 12, vignette: 45, shHue: 210, shAmt: 30, hiHue: 40, hiAmt: 25,
  shT: [[210, 30], [190, 16.8]],
  hiT: [[40, 25], [38, 15.4]],
}

function randomPixels(rnd: () => number, w: number, h: number): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < d.length; i++) d[i] = (rnd() * 256) | 0
  return d
}
function solid(w: number, h: number, v: number): Uint8ClampedArray {
  return new Uint8ClampedArray(w * h * 4).fill(v)
}
function randomLuma(rnd: () => number, w: number, h: number): Float32Array {
  const l = new Float32Array(w * h)
  for (let i = 0; i < l.length; i++) l[i] = rnd() * 255
  return l
}
function randomParams(rnd: () => number, over: number): RenderParams {
  const P = { ...DEF } as RenderParams
  for (const k of KEYS) {
    const [lo, hi] = RANGE[k] ?? [-100, 100], mid = (lo + hi) / 2, half = (hi - lo) / 2 * over
    const v = mid + (rnd() * 2 - 1) * half
    P[k] = rnd() < 0.5 ? Math.round(v) : v
    if (rnd() < 0.12) P[k] = DEF[k]
  }
  const list = (): [number, number][] => Array.from({ length: (rnd() * 4) | 0 }, () => [rnd() * 1200 - 400, rnd() * 150 - 20])
  P.shT = [[P.shHue, P.shAmt], ...list()]
  P.hiT = [[P.hiHue, P.hiAmt], ...list()]
  return P
}

/** Runs the port and the oracle side by side, each with its own LUTs and blur map, src → dst and in place. */
function bothWays(src: Uint8ClampedArray, w: number, h: number, y0: number, H: number, P: RenderParams, luma: Float32Array | null, bw = 0, bh = 0): Uint8ClampedArray {
  const mineBlur: BlurMap | null = luma ? blurLuma(luma, bw, bh) : null
  const refBlur = luma ? oracle.blurLuma(luma, bw, bh) : null
  const keep = src.slice()

  const mine = new Uint8ClampedArray(src.length).fill(7), ref = new Uint8ClampedArray(src.length).fill(7)
  process(src, mine, w, h, y0, H, P, buildLUTs(P), mineBlur)
  oracle.process(src, ref, w, h, y0, H, P, oracle.buildLUTs(P), refBlur)
  expect(diff(src, keep)).toBe('')
  expect(diff(mine, ref)).toBe('')

  const mineIn = src.slice(), refIn = src.slice()
  process(mineIn, mineIn, w, h, y0, H, P, buildLUTs(P), mineBlur)
  oracle.process(refIn, refIn, w, h, y0, H, P, oracle.buildLUTs(P), refBlur)
  expect(diff(mineIn, refIn)).toBe('')
  expect(diff(mineIn.subarray(0, w * h * 4), mine.subarray(0, w * h * 4))).toBe('')
  return mine
}

describe('LIN, toSrgb, wbGains', () => {
  it('LIN equals the oracle table', () => {
    expect(LIN).toBeInstanceOf(Float32Array)
    expect(diff(LIN, oracle.LIN)).toBe('')
    expect(LIN[0]).toBe(0)
    expect(LIN[255]).toBe(1)
  })

  it('toSrgb equals the oracle across and beyond 0..1', () => {
    for (let i = -20; i <= 1200; i++) { const x = i / 1000; expect(Object.is(toSrgb(x), oracle.toSrgb(x))).toBe(true) }
    for (const x of [0.0031308, 0.00313081, 0.0031307, 1e-9, 0, 1]) expect(Object.is(toSrgb(x), oracle.toSrgb(x))).toBe(true)
  })

  it('wbGains equals the oracle and keeps luma at 1', () => {
    for (let temp = -300; temp <= 300; temp += 25) for (let tint = -300; tint <= 300; tint += 25) {
      const g = wbGains({ temp, tint })
      expect(diff(g, oracle.wbGains({ temp, tint }))).toBe('')
      expect(0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2]).toBeCloseTo(1, 12)
    }
    expect(wbGains(DEF)).toStrictEqual([1, 1, 1])
  })
})

describe('toneCurve and buildLUTs', () => {
  const WB: [number, number][] = [[0, 0], [100, 100], [-100, -100], [100, -100], [-100, 100], [37, -62], [300, -300]]
  const TONE: [number, number, number][] = [[0, 0, 0], [100, 100, 100], [-100, -100, -100], [100, -100, 100], [-100, 100, -100], [100, -100, -100], [-100, 100, 100], [250, -250, 250]]
  const WBF: [number, number, number][] = [[0, 0, 0], [100, -100, 100], [-100, 100, 0], [100, 100, 50], [-100, -100, 100], [300, -300, 300], [-300, 300, -50]]

  it('every LUT entry is finite, within 0..255 and equal to the oracle over exposure -140..190', () => {
    let n = 0, builds = 0
    for (let exposure = -140; exposure <= 190; exposure += 10) for (const [temp, tint] of WB) for (const [highlights, shadows, contrast] of TONE) {
      const [whites, blacks, fade] = WBF[n++ % WBF.length]
      const P: Params = { ...DEF, exposure, temp, tint, highlights, shadows, contrast, whites, blacks, fade }
      const L = buildLUTs(P), R = oracle.buildLUTs(P)
      for (const c of ['r', 'g', 'b'] as const) {
        const a = L[c]
        if (!(a instanceof Float32Array) || a.length !== 256) throw new Error(`LUT ${c} has the wrong shape`)
        for (let i = 0; i < 256; i++) {
          const v = a[i]
          if (!Number.isFinite(v) || v < 0 || v > 255) throw new Error(`LUT ${c}[${i}] = ${v} for ${JSON.stringify(P)}`)
        }
        const d = diff(a, R[c])
        if (d) throw new Error(`LUT ${c} ${d} for ${JSON.stringify(P)}`)
      }
      builds++
    }
    expect(builds).toBe(34 * WB.length * TONE.length)
  })

  it('whites, blacks and fade at their extremes stay finite, in range and equal to the oracle', () => {
    for (const exposure of [-140, -75, -1, 0, 1, 75, 190]) for (const [whites, blacks, fade] of WBF) for (const [highlights, shadows, contrast] of TONE) {
      const P: Params = { ...DEF, exposure, whites, blacks, fade, highlights, shadows, contrast, temp: -40, tint: 55 }
      const L = buildLUTs(P), R = oracle.buildLUTs(P)
      for (const c of ['r', 'g', 'b'] as const) {
        for (let i = 0; i < 256; i++) if (!Number.isFinite(L[c][i]) || L[c][i] < 0 || L[c][i] > 255) throw new Error(`LUT ${c}[${i}] = ${L[c][i]} for ${JSON.stringify(P)}`)
        expect(diff(L[c], R[c])).toBe('')
      }
    }
  })

  it('toneCurve equals the oracle exactly for gains below, at and above 1', () => {
    const rnd = lcg(11)
    for (let t = 0; t < 60; t++) {
      const P = randomParams(rnd, 2.5)
      P.exposure = Math.round(-140 + rnd() * 330)
      for (const gain of [0.05, 0.3, 0.999, 1, 1.001, 2.7, 9]) for (let i = 0; i < 256; i++) {
        const v = toneCurve(i, P, gain)
        if (!Number.isFinite(v) || v < 0 || v > 1) throw new Error(`toneCurve(${i}) = ${v} gain ${gain} for ${JSON.stringify(P)}`)
        if (!Object.is(v, oracle.toneCurve(i, P, gain))) throw new Error(`toneCurve(${i}) differs, gain ${gain} for ${JSON.stringify(P)}`)
      }
    }
  })

  it('the default curve is the identity and darkening leaves white white', () => {
    const L = buildLUTs(DEF)
    for (let i = 0; i < 256; i++) expect(L.r[i]).toBeCloseTo(i, 3)
    for (const exposure of [-140, -100, -50, -10]) expect(toneCurve(255, { ...DEF, exposure }, 1)).toBeCloseTo(1, 12)
  })
})

describe('hueRgb, band, tintSum', () => {
  it('hueRgb equals the oracle, with the primaries where they belong', () => {
    for (let h = -720; h <= 1080; h += 0.5) expect(diff(hueRgb(h), oracle.hueRgb(h))).toBe('')
    expect(hueRgb(0)).toStrictEqual([1, 0, 0])
    expect(hueRgb(120)).toStrictEqual([0, 1, 0])
    expect(hueRgb(240)).toStrictEqual([0, 0, 1])
  })

  it('band equals the oracle for the hue windows the pixel loop uses', () => {
    const bands: [number, number, number, number][] = [[150, 178, 245, 272], [58, 80, 140, 165], [340, 358, 361, 362], [-1, 0, 50, 72]]
    for (const [a, b, c, d] of bands) for (let h = -10; h <= 370; h += 0.25) expect(Object.is(band(h, a, b, c, d), oracle.band(h, a, b, c, d))).toBe(true)
    expect(band(150, 150, 178, 245, 272)).toBe(0)
    expect(band(200, 150, 178, 245, 272)).toBe(1)
    expect(band(272, 150, 178, 245, 272)).toBe(0)
  })

  it('tintSum equals the oracle on random lists, wrapped hues and out-of-range amounts', () => {
    const rnd = lcg(5)
    for (let t = 0; t < 400; t++) {
      const list: [number, number][] = Array.from({ length: (rnd() * 5) | 0 }, () => [rnd() * 2000 - 800, rnd() < 0.2 ? 0 : rnd() * 180 - 40])
      const o = tintSum(list)
      expect(diff(o, oracle.tintSum(list))).toBe('')
      expect(Math.abs(0.2126 * o[0] + 0.7152 * o[1] + 0.0722 * o[2])).toBeLessThan(1e-9) // a tint never changes brightness
    }
    for (let h = -360; h <= 720; h += 7) for (const a of [-5, 0, 0.5, 30, 100, 250]) expect(diff(tintSum([[h, a]]), oracle.tintSum([[h, a]]))).toBe('')
  })

  it('tintSum ignores empty and switched-off layers and clamps the amount', () => {
    expect(tintSum([])).toStrictEqual([0, 0, 0])
    expect(tintSum([[210, 0], [40, -10]])).toStrictEqual([0, 0, 0])
    expect(tintSum([[210, 250]])).toStrictEqual(tintSum([[210, 100]]))
    expect(diff(tintSum(FULL_ON.shT), oracle.tintSum(FULL_ON.shT))).toBe('')
    expect(tintSum(FULL_ON.shT).some((v) => v !== 0)).toBe(true)
  })
})

describe('boxBlur and blurLuma', () => {
  const SIZES: [number, number, number][] = [[1, 1, 0], [1, 1, 3], [2, 2, 1], [4, 4, 6], [7, 3, 2], [3, 7, 2], [5, 5, 0], [2, 9, 20], [16, 12, 6], [64, 48, 6], [40, 27, 2], [31, 17, 11]]

  it('boxBlur equals the oracle, including radii wider than the image', () => {
    const rnd = lcg(21)
    for (const [W, H, r] of SIZES) {
      const a = randomLuma(rnd, W, H), keep = a.slice()
      const o = boxBlur(a, W, H, r)
      expect(o).toBeInstanceOf(Float32Array)
      expect(o).not.toBe(a)
      expect(diff(a, keep)).toBe('')
      expect(diff(o, oracle.boxBlur(a, W, H, r))).toBe('')
    }
  })

  it('boxBlur leaves flat fields flat', () => {
    for (const [W, H, r] of SIZES) for (const v of [0, 255]) {
      const a = new Float32Array(W * H).fill(v), o = boxBlur(a, W, H, r)
      expect(diff(o, oracle.boxBlur(a, W, H, r))).toBe('')
      expect(diff(o, a)).toBe('')
    }
  })

  it('blurLuma equals the oracle', () => {
    const rnd = lcg(22)
    for (const [w, h] of [[4, 4], [4, 256], [256, 4], [256, 171], [37, 64]]) {
      const l = randomLuma(rnd, w, h)
      const m = blurLuma(l, w, h), r = oracle.blurLuma(l, w, h)
      expect(m.w).toBe(w)
      expect(m.h).toBe(h)
      expect(m.w).toBe(r.w)
      expect(m.h).toBe(r.h)
      expect(m.d.length).toBe(w * h)
      expect(diff(m.d, r.d)).toBe('')
    }
    const flat = blurLuma(new Float32Array(48).fill(255), 8, 6)
    expect(diff(flat.d, oracle.blurLuma(new Float32Array(48).fill(255), 8, 6).d)).toBe('')
  })
})

describe('process', () => {
  it('matches the oracle byte for byte with every feature on, src → dst and in place', () => {
    const rnd = lcg(1), w = 53, h = 31
    const src = randomPixels(rnd, w, h), luma = randomLuma(rnd, 24, 14)
    const out = bothWays(src, w, h, 0, h, FULL_ON, luma, 24, 14)
    for (let i = 3; i < out.length; i += 4) expect(out[i]).toBe(255)
    expect(diff(out, src)).not.toBe('')
  })

  it('every feature in that test really changes the picture', () => {
    const rnd = lcg(1), w = 53, h = 31
    const src = randomPixels(rnd, w, h), blur = blurLuma(randomLuma(rnd, 24, 14), 24, 14)
    const run = (P: RenderParams, b: BlurMap | null) => { const d = new Uint8ClampedArray(src.length); process(src, d, w, h, 0, h, P, buildLUTs(P), b); return d }
    const full = run(FULL_ON, blur)
    const off: [string, RenderParams, BlurMap | null][] = [
      ['clarity', FULL_ON, null],
      ['vignette', { ...FULL_ON, vignette: 0 }, blur],
      ['shadow tints', { ...FULL_ON, shT: [] }, blur],
      ['highlight tints', { ...FULL_ON, hiT: [] }, blur],
      ['second shadow tint', { ...FULL_ON, shT: [FULL_ON.shT[0]] }, blur],
      ['second highlight tint', { ...FULL_ON, hiT: [FULL_ON.hiT[0]] }, blur],
      ['aquaSat', { ...FULL_ON, aquaSat: 0 }, blur],
      ['aquaHue', { ...FULL_ON, aquaHue: 0 }, blur],
      ['aquaLum', { ...FULL_ON, aquaLum: 0 }, blur],
      ['greenSat', { ...FULL_ON, greenSat: 0 }, blur],
      ['warmSat', { ...FULL_ON, warmSat: 0 }, blur],
      ['vibrance', { ...FULL_ON, vibrance: 0 }, blur],
      ['saturation', { ...FULL_ON, saturation: 0 }, blur],
    ]
    for (const [name, P, b] of off) expect(diff(run(P, b), full), name).not.toBe('')
    // shHue / shAmt are only read through the tint lists
    expect(diff(run({ ...FULL_ON, shHue: 0, shAmt: 0, hiHue: 0, hiAmt: 0 }, blur), full)).toBe('')
  })

  it('matches the oracle on random sliders pushed past their ranges, random sizes and random blur maps', () => {
    const rnd = lcg(2)
    for (let t = 0; t < 120; t++) {
      const w = 1 + ((rnd() * 28) | 0), h = 1 + ((rnd() * 20) | 0)
      const bw = 4 + ((rnd() * 20) | 0), bh = 4 + ((rnd() * 20) | 0)
      const P = randomParams(rnd, t % 3 === 0 ? 3 : 1)
      const luma = t % 4 === 3 ? null : randomLuma(rnd, bw, bh)
      bothWays(randomPixels(rnd, w, h), w, h, 0, h, P, luma, bw, bh)
    }
  })

  it('matches the oracle with every slider at the same extreme', () => {
    const rnd = lcg(3), w = 19, h = 13, src = randomPixels(rnd, w, h), luma = randomLuma(rnd, 9, 7)
    for (const v of [-300, -100, 100, 300]) {
      const P = { ...DEF } as RenderParams
      for (const k of KEYS) P[k] = v
      P.shT = [[v, v], [v * 2, Math.abs(v)]]
      P.hiT = [[-v, Math.abs(v)], [v, v]]
      bothWays(src, w, h, 0, h, P, luma, 9, 7)
    }
    for (const k of KEYS) for (const v of [-1000, -100, 100, 1000]) {
      const P: RenderParams = { ...FULL_ON, [k]: v }
      bothWays(src, w, h, 0, h, P, luma, 9, 7)
    }
  })

  it('a black-and-white grade is grey on every pixel', () => {
    const rnd = lcg(4), w = 16, h = 9, src = randomPixels(rnd, w, h)
    const P: RenderParams = { ...DEF, saturation: -100, contrast: 24, shT: [[210, 0]], hiT: [[40, 0]] }
    const out = bothWays(src, w, h, 0, h, P, null)
    for (let i = 0; i < out.length; i += 4) { expect(out[i]).toBe(out[i + 1]); expect(out[i + 1]).toBe(out[i + 2]) }
  })

  it('matches the oracle on all-black, all-white, grey and primary-colour frames', () => {
    const rnd = lcg(6), w = 21, h = 17
    const primaries = new Uint8ClampedArray(w * h * 4)
    const cols = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [0, 255, 255], [255, 0, 255], [255, 255, 0], [0, 128, 255], [10, 14, 12]]
    for (let p = 0; p < w * h; p++) primaries.set(cols[p % cols.length], p * 4)
    const frames = [solid(w, h, 0), solid(w, h, 255), solid(w, h, 128), solid(w, h, 1), solid(w, h, 254), primaries]
    const lumas: (Float32Array | null)[] = [null, new Float32Array(30).fill(0), new Float32Array(30).fill(255), randomLuma(rnd, 6, 5)]
    const sets: RenderParams[] = [{ ...DEF, shT: [], hiT: [] }, FULL_ON, randomParams(rnd, 1), randomParams(rnd, 3), { ...FULL_ON, exposure: 190 }, { ...FULL_ON, exposure: -140 }]
    for (const f of frames) for (const l of lumas) for (const P of sets) bothWays(f, w, h, 0, h, P, l, 6, 5)
  })

  it('leaves a picture alone at the defaults', () => {
    const rnd = lcg(7), w = 12, h = 8, src = randomPixels(rnd, w, h)
    for (let i = 3; i < src.length; i += 4) src[i] = 255
    const out = bothWays(src, w, h, 0, h, { ...DEF, shT: [[DEF.shHue, DEF.shAmt]], hiT: [[DEF.hiHue, DEF.hiAmt]] }, null)
    expect(diff(out, src)).toBe('')
  })

  it('matches the oracle on tiny images', () => {
    const rnd = lcg(8)
    for (const [w, h] of [[1, 1], [1, 5], [5, 1], [2, 2], [3, 1], [1, 2]]) for (const [bw, bh] of [[4, 4], [4, 9], [256, 4]]) {
      bothWays(randomPixels(rnd, w, h), w, h, 0, h, FULL_ON, randomLuma(rnd, bw, bh), bw, bh)
      bothWays(randomPixels(rnd, w, h), w, h, 0, h, randomParams(rnd, 2), randomLuma(rnd, bw, bh), bw, bh)
    }
  })

  it('processing in strips gives the same picture as one pass, and matches the oracle strip by strip', () => {
    const rnd = lcg(9), w = 23, H = 29
    const src = randomPixels(rnd, w, H), luma = randomLuma(rnd, 11, 13)
    const whole = bothWays(src, w, H, 0, H, FULL_ON, luma, 11, 13)
    const blur = blurLuma(luma, 11, 13), L = buildLUTs(FULL_ON)
    for (const step of [1, 4, 7, 29]) {
      const strips = new Uint8ClampedArray(src.length), inPlace = src.slice()
      for (let y = 0; y < H; y += step) {
        const hh = Math.min(step, H - y), a = y * w * 4, b = (y + hh) * w * 4
        process(src.subarray(a, b), strips.subarray(a, b), w, hh, y, H, FULL_ON, L, blur)
        process(inPlace.subarray(a, b), inPlace.subarray(a, b), w, hh, y, H, FULL_ON, L, blur)
        bothWays(src.slice(a, b), w, hh, y, H, FULL_ON, luma, 11, 13)
      }
      expect(diff(strips, whole)).toBe('')
      expect(diff(inPlace, whole)).toBe('')
    }
  })

  it('writes only the rows it was given and sets alpha to 255', () => {
    const rnd = lcg(10), w = 6, h = 3
    const src = randomPixels(rnd, w, 5), dst = new Uint8ClampedArray(src.length).fill(7)
    process(src, dst, w, h, 0, 5, FULL_ON, buildLUTs(FULL_ON), null)
    for (let i = 3; i < w * h * 4; i += 4) expect(dst[i]).toBe(255)
    for (let i = w * h * 4; i < dst.length; i++) expect(dst[i]).toBe(7)
  })

  it('ignores clarity without a blur map, reads Uint8Array sources and tolerates missing tint lists like the original', () => {
    const rnd = lcg(12), w = 14, h = 10, px = randomPixels(rnd, w, h)
    const bare = { ...FULL_ON } as Params as RenderParams
    delete (bare as Partial<RenderParams>).shT
    delete (bare as Partial<RenderParams>).hiT
    for (const P of [FULL_ON, bare]) {
      const src = new Uint8Array(px), mine = new Uint8ClampedArray(px.length), ref = new Uint8ClampedArray(px.length), noArg = new Uint8ClampedArray(px.length)
      process(src, mine, w, h, 0, h, P, buildLUTs(P), null)
      process(src, noArg, w, h, 0, h, P, buildLUTs(P))
      oracle.process(src, ref, w, h, 0, h, P, oracle.buildLUTs(P), null)
      expect(diff(mine, ref)).toBe('')
      expect(diff(noArg, ref)).toBe('')
      const same = new Uint8ClampedArray(px.length)
      process(src, same, w, h, 0, h, { ...P, clarity: 0 }, buildLUTs(P), null)
      expect(diff(same, mine)).toBe('')
    }
  })
})
