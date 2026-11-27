import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { analyzePixels, detectHorizon, percentile } from './analyze'
import type { Analysis, Box, Horizon, Point } from './types'

interface Photo { w: number; h: number; subj: Point | null }
interface Oracle {
  percentile(hist: ArrayLike<number>, total: number, q: number): number
  detectHorizon(lum: Float32Array, W: number, H: number): Horizon
  analyzePixels(d: Uint8ClampedArray, W: number, H: number, ph: Photo): Analysis
}
const oracle: Oracle = createRequire(import.meta.url)('../../legacy/oracle.cjs')

function lcg(seed: number): () => number {
  let s = seed >>> 0
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}

const show = (v: unknown): string => (Object.is(v, -0) ? '-0' : typeof v === 'object' && v !== null ? Object.prototype.toString.call(v) : String(v))

/**
 * '' when the two values are the same all the way down, otherwise the path of the first difference.
 * Stricter than the 1e-9 the port has to meet: numbers are compared with Object.is (NaN equals NaN, +0 differs
 * from -0), typed arrays must be of the same kind and equal element for element, a key that is present but
 * undefined differs from a missing one, and the order of keys counts.
 */
function firstDiff(a: unknown, b: unknown, path = '$'): string {
  if (Object.is(a, b)) return ''
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return `${path}: ${show(a)} vs ${show(b)}`
  if (ArrayBuffer.isView(a) || ArrayBuffer.isView(b)) {
    if (show(a) !== show(b)) return `${path}: ${show(a)} vs ${show(b)}`
    const x = a as unknown as ArrayLike<number>, y = b as unknown as ArrayLike<number>
    if (x.length !== y.length) return `${path}.length: ${x.length} vs ${y.length}`
    for (let i = 0; i < x.length; i++) if (!Object.is(x[i], y[i])) return `${path}[${i}]: ${show(x[i])} vs ${show(y[i])}`
    return ''
  }
  if (Array.isArray(a) !== Array.isArray(b)) return `${path}: array vs object`
  const ka = Object.keys(a), kb = Object.keys(b)
  if (ka.join() !== kb.join()) return `${path}: keys [${ka}] vs [${kb}]`
  for (const k of ka) {
    const diff = firstDiff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`)
    if (diff) return diff
  }
  return ''
}

/* ---------- synthetic scenes ---------- */

type RGB = [number, number, number]
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const sat01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)

function paint(W: number, H: number, fn: (x: number, y: number) => RGB): Uint8ClampedArray {
  const d = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = fn(x, y), i = (y * W + x) * 4
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255
  }
  return d
}
const flat = (W: number, H: number, c: RGB): Uint8ClampedArray => paint(W, H, () => c)

/** Sky over sea. The waterline sits at `at` of the height in the middle column and is turned by `deg` (clockwise positive). */
function seaSky(W: number, H: number, deg: number, seed: number, at = 0.45): Uint8ClampedArray {
  const rnd = lcg(seed), k = Math.tan(deg * Math.PI / 180)
  return paint(W, H, (x, y) => {
    const hy = H * at + k * (x - W / 2), t = sat01(y + 0.5 - hy), n = (rnd() - 0.5) * 8
    const sky = mix([110, 165, 235], [190, 215, 240], sat01(y / hy)), sea = mix([25, 85, 125], [15, 55, 95], sat01((y - hy) / (H - hy)))
    const c = mix(sky, sea, t)
    return [c[0] + n, c[1] + n, c[2] + n]
  })
}

/** A dark standing figure in front of a pale wall, over a textured green field. Optionally a small red ball on the wall. */
function figure(W: number, H: number, seed: number, fx: number, fy: number, ball = false): Uint8ClampedArray {
  const rnd = lcg(seed)
  return paint(W, H, (x, y) => {
    const u = x / W, v = y / H
    let c: RGB = [232, 226, 214]
    if (v >= 0.6) { const n = rnd(); c = [70 + n * 60, 120 + n * 70, 50 + n * 40] }
    if (((u - fx) / 0.05) ** 2 + ((v - fy) / 0.17) ** 2 < 1) c = [28, 24, 30]
    if (((u - fx) / 0.035) ** 2 + ((v - (fy - 0.21)) / 0.045) ** 2 < 1) c = [40, 30, 28]
    if (ball && Math.hypot(x - 0.75 * W, y - 0.3 * H) < 0.06 * H) c = [200, 40, 30]
    return c
  })
}

function noise(W: number, H: number, seed: number): Uint8ClampedArray {
  const rnd = lcg(seed)
  return paint(W, H, () => [rnd() * 256, rnd() * 256, rnd() * 256])
}

const greyGradient = (W: number, H: number): Uint8ClampedArray => paint(W, H, (x, y) => { const v = (x + y) / (W + H) * 255; return [v, v, v] })

const sunset = (W: number, H: number): Uint8ClampedArray =>
  paint(W, H, (_x, y) => { const v = y / H; return v < 0.62 ? mix([60, 40, 90], [250, 150, 50], v / 0.62) : mix([120, 60, 30], [20, 12, 14], (v - 0.62) / 0.38) })

/** Everything tinted blue, with two patches that should be white and are not. */
function blueCast(W: number, H: number, seed: number): Uint8ClampedArray {
  const rnd = lcg(seed)
  return paint(W, H, (x, y) => {
    const n = rnd() * 30, u = x / W, v = y / H
    const patch = (u > 0.125 && u < 0.34 && v > 0.125 && v < 0.375) || (u > 0.625 && u < 0.9 && v > 0.54 && v < 0.83)
    return patch ? [212 + n * 0.2, 224 + n * 0.2, 240 + n * 0.2] : [60 + n, 95 + n, 150 + n + v * 40]
  })
}

/** One block of colour on a pale ground, half-sizes given as shares of the frame. */
const block = (W: number, H: number, cx: number, cy: number, hw: number, hh: number): Uint8ClampedArray =>
  paint(W, H, (x, y) => (Math.abs(x / W - cx) < hw && Math.abs(y / H - cy) < hh ? [30, 30, 160] : [225, 220, 210]))

/** Six vertical bars of the pure primaries and secondaries: every pixel lands exactly on a hue bin edge. */
const bars = (W: number, H: number): Uint8ClampedArray => {
  const cols: RGB[] = [[255, 0, 0], [255, 255, 0], [0, 255, 0], [0, 255, 255], [0, 0, 255], [255, 0, 255]]
  return paint(W, H, (x) => cols[Math.min(5, Math.floor(x / W * 6))])
}

/** Soft blobs of random colour over a random ground: gives the subject search something to find or reject. */
function blobs(W: number, H: number, seed: number): Uint8ClampedArray {
  const rnd = lcg(seed), ground: RGB = [rnd() * 256, rnd() * 256, rnd() * 256]
  const list = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => ({
    x: rnd() * W, y: rnd() * H, rx: 2 + rnd() * W * 0.3, ry: 2 + rnd() * H * 0.3, c: [rnd() * 256, rnd() * 256, rnd() * 256] as RGB,
  }))
  const grain = rnd() * 24
  return paint(W, H, (x, y) => {
    let c = ground
    for (const b of list) if (((x - b.x) / b.rx) ** 2 + ((y - b.y) / b.ry) ** 2 < 1) c = b.c
    const n = (rnd() - 0.5) * grain
    return [c[0] + n, c[1] + n, c[2] + n]
  })
}

const L: Photo = { w: 4000, h: 3000, subj: null }
const P: Photo = { w: 3000, h: 4000, subj: null }
const tap = (ph: Photo, x: number, y: number): Photo => ({ ...ph, subj: { x, y } })

interface Scene { name: string; W: number; H: number; d: Uint8ClampedArray; ph: Photo; check?: (an: Analysis) => void }

const FIG = figure(320, 240, 6, 0.3, 0.55)
const FIG_BALL = figure(320, 240, 6, 0.3, 0.55, true)
/* What the rules find on their own in FIG_BALL: the ball, not the figure. */
const BALL_BOX: Box = oracle.analyzePixels(FIG_BALL, 320, 240, L).subject.box as Box
const inside = (b: Box, x: number, y: number): boolean => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1

const SCENES: Scene[] = [
  {
    name: 'sky over sea, level horizon', W: 320, H: 240, d: seaSky(320, 240, 0, 1), ph: L,
    check: (an) => {
      expect(an.horizon.found).toBe(true)
      expect(Math.abs(an.horizon.deg as number)).toBeLessThan(0.1)
      expect(an.horizon.pos as number).toBeCloseTo(0.45, 1)
      expect(an.hues.aqua).toBe(1)
      expect(an.subject.strong).toBe(false)
    },
  },
  {
    name: 'sky over sea, tilted +3 degrees', W: 320, H: 240, d: seaSky(320, 240, 3, 2), ph: L,
    check: (an) => { expect(an.horizon.found).toBe(true); expect(an.horizon.deg as number).toBeCloseTo(3, 1) },
  },
  {
    name: 'sky over sea, tilted -4 degrees', W: 320, H: 240, d: seaSky(320, 240, -4, 3), ph: L,
    check: (an) => { expect(an.horizon.found).toBe(true); expect(an.horizon.deg as number).toBeCloseTo(-4, 1) },
  },
  {
    name: 'sky over sea, tilted to the limit of the search (12 degrees)', W: 320, H: 240, d: seaSky(320, 240, 12, 4), ph: L,
    check: (an) => { expect(an.horizon.found).toBe(false); expect(an.horizon.deg).toBe(12) },
  },
  { name: 'sky over sea, tilted past the search range (20 degrees)', W: 320, H: 240, d: seaSky(320, 240, 20, 4), ph: L, check: (an) => expect(an.horizon.found).toBe(false) },
  {
    name: 'sky over sea, waterline too close to the top edge', W: 320, H: 240, d: seaSky(320, 240, 0, 5, 0.05), ph: L,
    check: (an) => { expect(an.horizon.found).toBe(false); expect(an.horizon.pos as number).toBeLessThan(0.08) },
  },
  {
    name: 'dark figure on a pale wall over a textured field', W: 320, H: 240, d: FIG, ph: L,
    check: (an) => {
      expect(an.subject.strong).toBe(true)
      expect(inside(an.subject.box as Box, 0.3, 0.5)).toBe(true)
      expect(an.wbEst).not.toBeNull()
      expect(an.hues.green).toBe(1)
      expect(an.pal).toHaveLength(2)
    },
  },
  {
    name: 'portrait orientation: figure, wall and field', W: 240, H: 320, d: figure(240, 320, 7, 0.6, 0.5), ph: P,
    check: (an) => {
      expect(an.sal.w).toBe(120)
      expect(an.sal.h).toBe(160)
      expect(an.subject.strong).toBe(true)
      expect(inside(an.subject.box as Box, 0.6, 0.45)).toBe(true)
    },
  },
  { name: 'portrait pixels with a landscape photo size (rotated frame)', W: 240, H: 320, d: figure(240, 320, 7, 0.6, 0.5), ph: L },
  {
    name: 'plain grey gradient', W: 320, H: 240, d: greyGradient(320, 240), ph: L,
    check: (an) => {
      expect(an.horizon).toEqual({ found: false })
      expect(an.subject.strong).toBe(false)
      expect(an.subject.box).toBeNull()
      expect(an.wbEst).toEqual({ t: 0, n: 0 })
      expect(an.sat).toBe(0)
    },
  },
  {
    name: 'all black', W: 320, H: 240, d: flat(320, 240, [0, 0, 0]), ph: L,
    check: (an) => {
      expect(an.p).toEqual({ pMx: 0, p005: 0, p10: 0, p50: 0, p90: 0, p95: 0, p995: 0 })
      expect(an.clipHi).toBe(0)
      expect(an.wbEst).toBeNull()
      expect(an.sal.tot).toBe(0)
      expect(an.horizon).toEqual({ found: false })
      expect(an.hues).toEqual({ aqua: 0, green: 0, warm: 0, chroma: 0 })
    },
  },
  {
    name: 'all white', W: 320, H: 240, d: flat(320, 240, [255, 255, 255]), ph: L,
    check: (an) => { expect(an.clipHi).toBe(1); expect(an.p.pMx).toBe(255); expect(an.wbEst).toBeNull(); expect(an.sal.tot).toBe(0) },
  },
  { name: 'flat mid grey', W: 320, H: 240, d: flat(320, 240, [128, 128, 128]), ph: L, check: (an) => expect(an.wbEst).toEqual({ t: 0, n: 0 }) },
  { name: 'flat saturated red', W: 320, H: 240, d: flat(320, 240, [255, 0, 0]), ph: L, check: (an) => { expect(an.hues.warm).toBe(1); expect(an.sat).toBe(1) } },
  { name: '16 x 16 noise', W: 16, H: 16, d: noise(16, 16, 9), ph: { w: 1600, h: 1600, subj: null }, check: (an) => { expect(an.n).toBe(256); expect(an.sal.w).toBe(8); expect(an.sal.I).toHaveLength(81) } },
  { name: '16 x 16 black', W: 16, H: 16, d: flat(16, 16, [0, 0, 0]), ph: { w: 1600, h: 1600, subj: null } },
  { name: '16 x 16 white, tapped', W: 16, H: 16, d: flat(16, 16, [255, 255, 255]), ph: { w: 1600, h: 1600, subj: { x: 0.5, y: 0.5 } } },
  { name: '16 x 24 block', W: 16, H: 24, d: block(16, 24, 0.5, 0.5, 0.2, 0.2), ph: { w: 2000, h: 3000, subj: null } },
  { name: 'odd sizes (213 x 319) drop the last row and column from the half-size map', W: 213, H: 319, d: figure(213, 319, 8, 0.4, 0.5), ph: { w: 2130, h: 3190, subj: null }, check: (an) => { expect(an.sal.w).toBe(106); expect(an.sal.h).toBe(159) } },
  {
    name: 'sunset gradient', W: 320, H: 213, d: sunset(320, 213), ph: { w: 6000, h: 4000, subj: null },
    check: (an) => { expect(an.hues.warm).toBeGreaterThan(0.9); expect(an.p.p50).toBeLessThan(140); expect(an.pal.length).toBeGreaterThanOrEqual(4) },
  },
  {
    name: 'blue cast with patches that should be white', W: 320, H: 240, d: blueCast(320, 240, 11), ph: L,
    check: (an) => { expect(an.wbEst).not.toBeNull(); expect((an.wbEst as { t: number }).t).toBeGreaterThan(20); expect(an.hues.aqua).toBe(1) },
  },
  { name: 'colour noise', W: 320, H: 240, d: noise(320, 240, 12), ph: L, check: (an) => { expect(an.horizon.found).toBe(false); expect(an.pal).toHaveLength(4) } },
  { name: 'pure colour bars on the hue bin edges', W: 320, H: 240, d: bars(320, 240), ph: L, check: (an) => expect(an.hues.chroma).toBe(1) },
  {
    name: 'subject too tall and wide for the narrow crops', W: 320, H: 240, d: block(320, 240, 0.5, 0.5, 0.31, 0.17), ph: L,
    check: (an) => { const b = an.subject.box as Box; expect(b.x1 - b.x0).toBeGreaterThan(0.6); expect(an.crops.map((c) => c.key)).toEqual(['tight', '4:5', '1:1', '16:9', '9:16']) },
  },
  { name: 'wide low subject', W: 320, H: 240, d: block(320, 240, 0.5, 0.625, 0.34, 0.06), ph: L, check: (an) => expect(an.subject.strong).toBe(true) },
  { name: 'subject wider than three quarters of the frame is not a subject', W: 320, H: 240, d: block(320, 240, 0.5, 0.5, 0.45, 0.1), ph: L },
  { name: 'small subject in a corner', W: 320, H: 240, d: block(320, 240, 0.06, 0.08, 0.05, 0.07), ph: L, check: (an) => expect(an.subject.strong).toBe(true) },

  /* a tapped subject */
  {
    name: 'tap inside the detected box keeps that box', W: 320, H: 240, d: FIG_BALL, ph: tap(L, 0.75, 0.3),
    check: (an) => { expect(inside(BALL_BOX, 0.75, 0.3)).toBe(true); expect(an.subject).toEqual({ x: 0.75, y: 0.3, strong: true, box: BALL_BOX }) },
  },
  {
    name: 'tap on the edge of the detected box still counts as inside', W: 320, H: 240, d: FIG_BALL, ph: tap(L, BALL_BOX.x0, BALL_BOX.y1),
    check: (an) => expect(an.subject.box).toEqual(BALL_BOX),
  },
  {
    name: 'tap outside the detected box, on another thing, grows a box around it', W: 320, H: 240, d: FIG_BALL, ph: tap(L, 0.3, 0.5),
    check: (an) => {
      expect(inside(BALL_BOX, 0.3, 0.5)).toBe(false)
      const b = an.subject.box as Box
      expect(b).not.toEqual(BALL_BOX)
      expect(inside(b, 0.3, 0.5)).toBe(true)
      expect(b.y1 - b.y0).toBeGreaterThan(0.3)
      expect(an.subject.x).toBe(0.3)
      expect(an.subject.y).toBe(0.5)
    },
  },
  {
    name: 'tap outside the detected box, on even texture, falls back to a fixed box', W: 320, H: 240, d: FIG_BALL, ph: tap(L, 0.8, 0.8),
    check: (an) => expect(an.subject.box).toEqual({ x0: Math.max(0, 0.8 - 0.07), x1: Math.min(1, 0.8 + 0.07), y0: Math.max(0, 0.8 - 0.1), y1: Math.min(1, 0.8 + 0.1) }),
  },
  { name: 'tap on the blank wall', W: 320, H: 240, d: FIG_BALL, ph: tap(L, 0.8, 0.12) },
  { name: 'tap at the top left corner clips the fallback box', W: 320, H: 240, d: FIG_BALL, ph: tap(L, 0, 0), check: (an) => expect(an.subject.box).toEqual({ x0: 0, x1: 0.07, y0: 0, y1: 0.1 }) },
  { name: 'tap at the bottom right corner (x = y = 1)', W: 320, H: 240, d: FIG_BALL, ph: tap(L, 1, 1) },
  { name: 'tap near the bottom left corner', W: 320, H: 240, d: FIG_BALL, ph: tap(L, 0.02, 0.97) },
  { name: 'tap where nothing was detected (level horizon)', W: 320, H: 240, d: seaSky(320, 240, 0, 1), ph: tap(L, 0.5, 0.7), check: (an) => { expect(an.subject.strong).toBe(true); expect(an.subject.box).not.toBeNull() } },
  { name: 'tap on an all-black frame', W: 320, H: 240, d: flat(320, 240, [0, 0, 0]), ph: tap(L, 0.25, 0.75), check: (an) => expect(an.subject.box).toEqual({ x0: 0.25 - 0.07, x1: 0.25 + 0.07, y0: 0.75 - 0.1, y1: 0.75 + 0.1 }) },
  { name: 'tap on the figure in a portrait frame', W: 240, H: 320, d: figure(240, 320, 7, 0.6, 0.5), ph: tap(P, 0.6, 0.45) },
  { name: 'tap away from the figure in a portrait frame', W: 240, H: 320, d: figure(240, 320, 7, 0.6, 0.5), ph: tap(P, 0.15, 0.2) },
]

describe('percentile', () => {
  it('matches the oracle on random histograms', () => {
    const rnd = lcg(101)
    for (let n = 0; n < 300; n++) {
      const hist = new Float64Array(256)
      const lo = Math.floor(rnd() * 256), hi = lo + Math.floor(rnd() * (256 - lo))
      let total = 0
      for (let i = lo; i <= hi; i++) { hist[i] = Math.floor(rnd() * 500); total += hist[i] }
      for (const q of [0, 0.005, 0.1, 0.5, 0.9, 0.95, 0.995, 1, rnd()]) expect(percentile(hist, total, q), `case ${n} q ${q}`).toBe(oracle.percentile(hist, total, q))
    }
  })

  it('returns 0 for q = 0, the only filled bin for a single value, and 255 when the total is never reached', () => {
    const hist = new Float64Array(256)
    hist[40] = 10
    expect(percentile(hist, 10, 0)).toBe(0)
    expect(percentile(hist, 10, 0.5)).toBe(40)
    expect(percentile(hist, 10, 1)).toBe(40)
    expect(percentile(hist, 11, 1)).toBe(255)
    expect(percentile(new Float64Array(256), 0, 0.5)).toBe(0)
    for (const [total, q] of [[10, 0], [10, 0.5], [10, 1], [11, 1], [0, 0.5]]) expect(percentile(hist, total, q)).toBe(oracle.percentile(hist, total, q))
  })

  it('accepts a plain array of counts', () => {
    const rnd = lcg(102), hist = Array.from({ length: 256 }, () => Math.floor(rnd() * 9))
    const total = hist.reduce((s, v) => s + v, 0)
    for (const q of [0.005, 0.5, 0.995]) expect(percentile(hist, total, q)).toBe(oracle.percentile(hist, total, q))
  })
})

/* ---------- luminance fields for detectHorizon ---------- */

/** A bright upper half over a dark lower half, split by a line turned by `deg`, with optional noise. */
function edgeLum(W: number, H: number, deg: number, at: number, top: number, bottom: number, grain: number, seed: number): Float32Array {
  const rnd = lcg(seed), k = Math.tan(deg * Math.PI / 180), l = new Float32Array(W * H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const hy = H * at + k * (x - W / 2), t = sat01(y + 0.5 - hy)
    l[y * W + x] = top + (bottom - top) * t + (rnd() - 0.5) * grain
  }
  return l
}
/** A 40 x 6 strip with an edge under row 2: strong in the first `strong` columns, weak in the rest. */
function strip(strong: number): Float32Array {
  const W = 40, H = 6, l = new Float32Array(W * H)
  for (let y = 3; y < H; y++) for (let x = 0; x < W; x++) l[y * W + x] = x < strong ? 60 : 10
  return l
}
function lumOf(d: Uint8ClampedArray): Float32Array {
  const l = new Float32Array(d.length / 4)
  for (let i = 0, j = 0; j < l.length; i += 4, j++) l[j] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]
  return l
}

describe('detectHorizon', () => {
  const same = (l: Float32Array, W: number, H: number, label: string): Horizon => {
    const before = l.slice(), mine = detectHorizon(l, W, H)
    expect(firstDiff(mine, oracle.detectHorizon(l, W, H)), label).toBe('')
    expect(firstDiff(l, before), `${label}: input changed`).toBe('')
    return mine
  }

  it('matches the oracle on a clean edge at every tilt from -15 to +15 degrees', () => {
    for (let deg = -15; deg <= 15; deg += 0.5) {
      const hz = same(edgeLum(320, 240, deg, 0.5, 200, 60, 0, 1), 320, 240, `tilt ${deg}`)
      if (Math.abs(deg) <= 11) { expect(hz.found, `tilt ${deg}`).toBe(true); expect(Math.abs((hz.deg as number) - deg), `tilt ${deg}`).toBeLessThan(0.2) }
      if (Math.abs(deg) >= 12) expect(hz.found, `tilt ${deg}`).toBe(false)
    }
  })

  it('matches the oracle on noisy edges of varied size, position, contrast and polarity', () => {
    const rnd = lcg(202)
    let found = 0, missed = 0
    for (let n = 0; n < 120; n++) {
      const W = 16 + Math.floor(rnd() * 305), H = 16 + Math.floor(rnd() * 305)
      const top = rnd() * 255, bottom = rnd() * 255
      const hz = same(edgeLum(W, H, (rnd() - 0.5) * 30, rnd(), top, bottom, rnd() * rnd() * 80, 1000 + n), W, H, `case ${n} ${W}x${H}`)
      if (hz.found) found++; else missed++
    }
    expect(found).toBeGreaterThan(10)
    expect(missed).toBeGreaterThan(10)
  })

  it('matches the oracle on flat, saturated and random fields', () => {
    const rnd = lcg(203)
    expect(same(new Float32Array(320 * 240), 320, 240, 'black')).toEqual({ found: false })
    expect(same(new Float32Array(320 * 240).fill(255), 320, 240, 'white')).toEqual({ found: false })
    for (let n = 0; n < 40; n++) {
      const W = 3 + Math.floor(rnd() * 70), H = 3 + Math.floor(rnd() * 70), l = new Float32Array(W * H), amp = 10 + rnd() * 245
      for (let i = 0; i < l.length; i++) l[i] = rnd() * amp
      same(l, W, H, `noise ${n} ${W}x${H}`)
    }
  })

  it('matches the oracle on the luminance of every scene', () => {
    for (const s of SCENES) same(lumOf(s.d), s.W, s.H, s.name)
  })

  it('gives up when too few edge pixels survive the strength cut', () => {
    expect(same(strip(10), 40, 6, 'strip 10')).toEqual({ found: false })
    expect(same(strip(14), 40, 6, 'strip 14').deg).toBeTypeOf('number')
    expect(same(strip(30), 40, 6, 'strip 30').span).toBe(0.7)
  })

  it('needs at least as many edge pixels as the frame is wide', () => {
    /* a level step under the first k columns of a 41 x 20 field puts 2 * k - 3 pixels on the edge */
    const part = (k: number): Float32Array => {
      const W = 41, H = 20, l = new Float32Array(W * H)
      for (let y = 10; y < H; y++) for (let x = 0; x < k; x++) l[y * W + x] = 60
      return l
    }
    expect(same(part(21), 41, 20, '39 edge pixels')).toEqual({ found: false })
    expect(same(part(22), 41, 20, '41 edge pixels').deg).toBeTypeOf('number')
  })

  it('accepts an edge under exactly 55% of the columns and rejects one column less', () => {
    const part = (k: number): Float32Array => {
      const W = 60, H = 30, l = new Float32Array(W * H)
      for (let y = 15; y < H; y++) for (let x = 5; x < 5 + k; x++) l[y * W + x] = y === 15 ? 30 : 60
      return l
    }
    const at = same(part(33), 60, 30, '33 columns')
    expect(at.span).toBe(0.55)
    expect(at.found).toBe(true)
    const under = same(part(32), 60, 30, '32 columns')
    expect(under.span as number).toBeLessThan(0.55)
    expect(under.found).toBe(false)
  })

  it('reports several edges by the strongest one', () => {
    const W = 200, H = 150, l = new Float32Array(W * H)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) l[y * W + x] = y < 40 ? 220 : y < 100 ? 180 : 30
    const hz = same(l, W, H, 'two edges')
    expect(hz.found).toBe(true)
    expect(hz.pos as number).toBeCloseTo(100 / 149, 1)
  })
})

describe('analyzePixels', () => {
  const same = (s: Pick<Scene, 'W' | 'H' | 'd' | 'ph'>, label: string): Analysis => {
    const before = s.d.slice(), ph = JSON.stringify(s.ph)
    const mine = analyzePixels(s.d, s.W, s.H, s.ph), ref = oracle.analyzePixels(s.d, s.W, s.H, s.ph)
    expect(firstDiff(mine, ref), label).toBe('')
    expect(firstDiff(s.d, before), `${label}: pixels changed`).toBe('')
    expect(JSON.stringify(s.ph), `${label}: photo changed`).toBe(ph)
    return mine
  }

  it('has at least a dozen distinct scenes', () => {
    expect(SCENES.length).toBeGreaterThanOrEqual(12)
    expect(new Set(SCENES.map((s) => s.name)).size).toBe(SCENES.length)
  })

  for (const s of SCENES) {
    it(`matches the oracle: ${s.name}`, () => {
      const an = same(s, s.name)
      s.check?.(an)
    })
  }

  it('returns the fields of the contract, in the original order, with the original array kinds', () => {
    const an = analyzePixels(FIG, 320, 240, L)
    expect(Object.keys(an)).toEqual(['hist', 'n', 'p', 'clipHi', 'sat', 'hues', 'wbEst', 'pal', 'horizon', 'subject', 'sal', 'crops'])
    expect(an.hist).toBeInstanceOf(Float64Array)
    expect(an.hist).toHaveLength(256)
    expect(an.sal.I).toBeInstanceOf(Float64Array)
    expect(an.sal.I).toHaveLength((an.sal.w + 1) * (an.sal.h + 1))
    expect(an.n).toBe(320 * 240)
    let total = 0
    for (const v of an.hist) total += v
    expect(total).toBe(an.n)
    expect(an.crops.map((c) => [c.key, c.aspect])).toEqual([['tight', 'orig'], ['4:5', '4:5'], ['1:1', '1:1'], ['16:9', '16:9'], ['9:16', '9:16']])
  })

  it('ignores the alpha channel', () => {
    const d = FIG.slice(), rnd = lcg(301)
    for (let i = 3; i < d.length; i += 4) d[i] = rnd() * 256
    expect(firstDiff(analyzePixels(d, 320, 240, L), analyzePixels(FIG, 320, 240, L))).toBe('')
    same({ W: 320, H: 240, d, ph: L }, 'random alpha')
  })

  it('matches the oracle wherever the same scene is tapped', () => {
    const rnd = lcg(302)
    let kept = 0, other = 0
    for (let n = 0; n < 60; n++) {
      const x = n < 4 ? [0, 1, 0, 1][n] : rnd(), y = n < 4 ? [0, 0, 1, 1][n] : rnd()
      const an = same({ W: 320, H: 240, d: FIG_BALL, ph: tap(L, x, y) }, `tap ${x},${y}`)
      expect(an.subject.strong).toBe(true)
      expect(an.subject.box).not.toBeNull()
      if (firstDiff(an.subject.box, BALL_BOX) === '') kept++; else other++
    }
    expect(other).toBeGreaterThan(40)
    for (let n = 0; n < 12; n++) {
      const x = BALL_BOX.x0 + rnd() * (BALL_BOX.x1 - BALL_BOX.x0), y = BALL_BOX.y0 + rnd() * (BALL_BOX.y1 - BALL_BOX.y0)
      expect(same({ W: 320, H: 240, d: FIG_BALL, ph: tap(L, x, y) }, `tap in box ${x},${y}`).subject.box).toEqual(BALL_BOX)
      kept++
    }
    expect(kept).toBeGreaterThanOrEqual(12)
  })

  it('matches the oracle for every photo shape over the same pixels', () => {
    const d = block(320, 240, 0.35, 0.4, 0.12, 0.25)
    for (const [w, h] of [[4000, 3000], [3000, 4000], [3000, 3000], [3840, 2160], [2160, 3840], [9000, 1000], [1000, 9000], [1, 1]]) {
      for (const subj of [null, { x: 0.35, y: 0.4 }, { x: 0.9, y: 0.9 }]) same({ W: 320, H: 240, d, ph: { w, h, subj } }, `${w}x${h} ${JSON.stringify(subj)}`)
    }
  })

  it('matches the oracle on seeded random scenes of every small size', () => {
    const rnd = lcg(303)
    let strong = 0, weak = 0, wb = 0, hz = 0
    for (let n = 0; n < 150; n++) {
      const W = 16 + Math.floor(rnd() * (n < 100 ? 81 : 305)), H = 16 + Math.floor(rnd() * (n < 100 ? 81 : 305))
      const kind = n % 5
      const d = kind === 0 ? noise(W, H, 5000 + n)
        : kind === 1 ? seaSky(W, H, (rnd() - 0.5) * 16, 5000 + n, 0.2 + rnd() * 0.6)
          : kind === 2 ? figure(W, H, 5000 + n, 0.15 + rnd() * 0.7, 0.3 + rnd() * 0.4, rnd() < 0.5)
            : blobs(W, H, 5000 + n)
      const ph: Photo = { w: 500 + Math.floor(rnd() * 5000), h: 500 + Math.floor(rnd() * 5000), subj: rnd() < 0.3 ? { x: rnd(), y: rnd() } : null }
      const an = same({ W, H, d, ph }, `case ${n} kind ${kind} ${W}x${H}`)
      if (!ph.subj) { if (an.subject.strong) strong++; else weak++ }
      if (an.wbEst) wb++
      if (an.horizon.found) hz++
    }
    expect(strong).toBeGreaterThan(10)
    expect(weak).toBeGreaterThan(10)
    expect(wb).toBeGreaterThan(10)
    expect(hz).toBeGreaterThan(5)
  })

  it('matches the oracle on both sides of each fixed limit', () => {
    /* a pixel at 250 is clipped and cannot be the white point */
    expect(same({ W: 64, H: 48, d: flat(64, 48, [249, 249, 249]), ph: L }, 'grey 249').wbEst).toEqual({ t: 0, n: 0 })
    expect(same({ W: 64, H: 48, d: flat(64, 48, [250, 250, 250]), ph: L }, 'grey 250').wbEst).toBeNull()
    /* a swatch needs more than 2.5% of the pixels, the neutral remainder more than 4% */
    const first = (k: number, a: RGB, b: RGB): Uint8ClampedArray => paint(40, 40, (x, y) => (y * 40 + x < k ? a : b))
    expect(same({ W: 40, H: 40, d: first(40, [200, 40, 40], [120, 120, 120]), ph: L }, '40 red').pal).toHaveLength(1)
    expect(same({ W: 40, H: 40, d: first(41, [200, 40, 40], [120, 120, 120]), ph: L }, '41 red').pal).toHaveLength(2)
    expect(same({ W: 40, H: 40, d: first(64, [120, 120, 120], [200, 40, 40]), ph: L }, '64 grey').pal).toHaveLength(1)
    expect(same({ W: 40, H: 40, d: first(65, [120, 120, 120], [200, 40, 40]), ph: L }, '65 grey').pal).toHaveLength(2)
    /* the white point needs more than 0.8% of the pixels: 112 of 14000 is not enough, 113 is */
    const bright = (k: number): Uint8ClampedArray => paint(140, 100, (x, y) => (y * 140 + x < k ? [200, 200, 200] : [40, 40, 40]))
    expect(same({ W: 140, H: 100, d: bright(112), ph: L }, '112 bright').wbEst).toBeNull()
    expect(same({ W: 140, H: 100, d: bright(113), ph: L }, '113 bright').wbEst).toEqual({ t: 0, n: 0 })
    /* and only pixels of luma 100 or more count, however dark the frame: the bluish ones at 94 are left out */
    const dim = paint(140, 100, (x, y) => (y >= 4 ? [40, 40, 40] : x % 2 ? [90, 95, 102] : [120, 110, 104]))
    expect((same({ W: 140, H: 100, d: dim, ph: L }, 'dim strip').wbEst as { t: number }).t).toBeLessThan(0)
    /* saturation is averaged over the pixels strictly between 25 and 242 */
    const halves = (c: RGB): Uint8ClampedArray => paint(40, 40, (x) => (x < 20 ? [200, 60, 60] : c))
    expect(same({ W: 40, H: 40, d: halves([25, 25, 25]), ph: L }, 'luma 25').sat).toBeCloseTo(0.7, 9)
    expect(same({ W: 40, H: 40, d: halves([26, 26, 26]), ph: L }, 'luma 26').sat).toBeCloseTo(0.35, 9)
    expect(same({ W: 40, H: 40, d: halves([242, 242, 242]), ph: L }, 'luma 242').sat).toBeCloseTo(0.7, 9)
    expect(same({ W: 40, H: 40, d: halves([241, 241, 241]), ph: L }, 'luma 241').sat).toBeCloseTo(0.35, 9)
    /* a faint patch only becomes a subject once its contrast clears the floor */
    const strong: boolean[] = []
    for (let delta = 1; delta <= 30; delta++) {
      const v = 128 + delta
      const d = paint(160, 120, (x, y) => (Math.abs(x - 60) < 12 && Math.abs(y - 50) < 12 ? [v, v, v] : [128, 128, 128]))
      strong.push(same({ W: 160, H: 120, d, ph: L }, `faint patch +${delta}`).subject.strong)
    }
    expect(strong.indexOf(true)).toBe(12)
    expect(strong.lastIndexOf(false)).toBe(11)
  })

  it('takes the white point from the least colourful quarter of the bright pixels only', () => {
    /* A bright strip over a dark frame. Its pixels fall evenly into the 14 saturation bins; the palest
       `cool` bins lean blue and the rest lean red, so the estimate shows how many bins were averaged. */
    const strip = (cool: number): Uint8ClampedArray => paint(140, 100, (x, y) => {
      if (y >= 4) return [40, 40, 40]
      const k = x % 14, mn = Math.round(240 * (1 - (k + 0.5) / 100)), mid = (240 + mn) >> 1
      return k < cool ? [mn, mid, 240] : [240, mid, mn]
    })
    const t = [2, 3, 4, 5, 14].map((cool) => (same({ W: 140, H: 100, d: strip(cool), ph: L }, `cool bins ${cool}`).wbEst as { t: number }).t)
    /* a quarter of 14 evenly filled bins is reached with the fourth: the fifth and later ones never count */
    expect(t[0]).toBeLessThan(t[1])
    expect(t[1]).toBeLessThan(t[2])
    expect(t[2]).toBeGreaterThan(0)
    expect(t[3]).toBe(t[2])
    expect(t[4]).toBe(t[2])
  })

  it('matches the oracle on extreme pixel values', () => {
    const rnd = lcg(304)
    const cases: [string, Uint8ClampedArray][] = [
      ['only 0 and 255 per channel', paint(64, 48, () => [rnd() < 0.5 ? 0 : 255, rnd() < 0.5 ? 0 : 255, rnd() < 0.5 ? 0 : 255])],
      ['near white, just under and over the clipping limit', paint(64, 48, () => { const v = 246 + Math.floor(rnd() * 10); return [v, v - Math.floor(rnd() * 3), v] })],
      ['near black', paint(64, 48, () => [rnd() * 4, rnd() * 4, rnd() * 4])],
      ['chroma right at the colourful limit (26 and 27)', paint(64, 48, (x) => (x % 2 ? [126, 100, 100] : [127, 100, 100]))],
      ['black and white checkerboard', paint(64, 48, (x, y) => ((x + y) % 2 ? [255, 255, 255] : [0, 0, 0]))],
      ['black and white halves', paint(64, 48, (_x, y) => (y < 24 ? [255, 255, 255] : [0, 0, 0]))],
      ['one bright pixel on black', (() => { const d = flat(64, 48, [0, 0, 0]); d[(20 * 64 + 30) * 4] = 255; return d })()],
      ['pale tint, just inside and outside the white-point limit', paint(64, 48, (x) => (x % 2 ? [240, 240, 207] : [240, 240, 206]))],
    ]
    for (const [label, d] of cases) {
      same({ W: 64, H: 48, d, ph: L }, label)
      same({ W: 64, H: 48, d, ph: tap(P, 0.5, 0.5) }, `${label}, tapped`)
    }
  })
})
