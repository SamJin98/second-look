import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import * as mine from './fixes'
import { DEF, FULL, LOOKS, LOOK_AMT } from './params'
import type { Analysis, Base, Fix, FixId, Horizon, Hues, LookId, ParamKey, PhotoState, ToneState } from './types'

type Api = Pick<
  typeof mine,
  'suggestTone' | 'makeBase' | 'layers' | 'finalParams' | 'fixOn' | 'needsFix' | 'setFixes' | 'resize' | 'applyDefaults' | 'initPhotoFrom' | 'anKeyOf'
>
interface Oracle extends Api {
  analyzePixels(d: Uint8ClampedArray, W: number, H: number, ph: PhotoState): Analysis
  percentile(hist: Float64Array, total: number, q: number): number
}
const oracle: Oracle = createRequire(import.meta.url)('../../legacy/oracle.cjs')

function lcg(seed: number): () => number {
  let s = seed >>> 0
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}

const show = (v: unknown): string => (Object.is(v, -0) ? '-0' : typeof v === 'object' && v !== null ? Object.prototype.toString.call(v) : String(v))

/**
 * '' when the two values are the same all the way down, otherwise the path of the first difference.
 * Numbers are compared with Object.is (NaN equals NaN, +0 differs from -0), a key that is present but undefined
 * differs from a missing one, and the order of keys counts.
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
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return `${path}.length: ${a.length} vs ${b.length}`
    for (let i = 0; i < a.length; i++) { const d = firstDiff(a[i], b[i], `${path}[${i}]`); if (d) return d }
    return ''
  }
  const ka = Object.keys(a), kb = Object.keys(b)
  if (ka.join() !== kb.join()) return `${path} keys: ${ka.join()} vs ${kb.join()}`
  for (const k of ka) { const d = firstDiff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`); if (d) return d }
  return ''
}

const STATES: ToneState[] = [{ exp: false, lev: false }, { exp: true, lev: false }, { exp: false, lev: true }, { exp: true, lev: true }]
const FIX_IDS: FixId[] = ['brighten', 'darken', 'haze', 'highlights', 'shadows', 'castBlue', 'castYellow', 'castGreen', 'castMagenta', 'richer', 'calmer', 'level']
const LOOK_IDS: LookId[] = LOOKS.map((l) => l.id)
const KEYS = Object.keys(DEF) as ParamKey[]

/** A photo that has been through edits already, so initPhotoFrom has something to reset. */
function photo(id = 1, w = 960, h = 640): PhotoState {
  return { id, w, h, angle: 0, crop: { ...FULL }, aspect: 'free', subj: null, adjust: { ...DEF }, look: 'none', lookAmt: LOOK_AMT, fix: {}, base: null, an: null, anKey: '' }
}

/* ---------- inputs: real analyses of synthetic frames ---------- */

type Rgb = [number, number, number]
function analyzed(W: number, H: number, seed: number, px: (x: number, y: number, rnd: () => number) => Rgb): Analysis {
  const rnd = lcg(seed), d = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = px(x, y, rnd), i = (y * W + x) * 4
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255
  }
  return oracle.analyzePixels(d, W, H, photo(1, W * 10, H * 10))
}
const gray = (v: number, rnd: () => number, j = 3): Rgb => [v + (rnd() - 0.5) * j, v + (rnd() - 0.5) * j, v + (rnd() - 0.5) * j]
const W = 96, H = 64
/** Bright sky over dark ground, split along a line tilted by `deg`; only the left `part` of the frame shows the line. */
const tilted = (deg: number, part = 1): Analysis =>
  analyzed(160, 100, 7, (x, y, r) => {
    if (x >= 160 * part) return gray(128, r, 0)
    return y < 50 + Math.tan(deg * Math.PI / 180) * (x - 80) ? gray(205, r, 6) : gray(70, r, 6)
  })

const SCENES: Record<string, Analysis> = {
  dark: analyzed(W, H, 1, (_x, _y, r) => gray(35 + 75 * r(), r)),
  brightUnclipped: analyzed(W, H, 2, (_x, _y, r) => gray(150 + 88 * r(), r)),
  brightBlown: analyzed(W, H, 3, (_x, _y, r) => (r() < 0.15 ? [255, 255, 255] : gray(160 + 80 * r(), r))),
  night: analyzed(W, H, 4, (_x, _y, r) => (r() < 0.07 ? gray(200 + 50 * r(), r) : gray(4 + 36 * r(), r))),
  nightWarmLights: analyzed(W, H, 4, (_x, _y, r) => (r() < 0.07 ? [200 + 55 * r(), 180 + 40 * r(), 120] : gray(4 + 36 * r(), r))),
  backlitDaylight: analyzed(W, H, 5, (_x, y, r) => (y < H * 0.45 ? gray(225 + 24 * r(), r) : gray(10 + 35 * r(), r))),
  sunset: analyzed(W, H, 6, (_x, _y, r) => { const v = 120 + 110 * r(); return [v, v * 0.55, v * 0.2] }),
  flatGray: analyzed(W, H, 7, () => [128, 128, 128]),
  medianZero: analyzed(W, H, 8, (_x, _y, r) => (r() < 0.6 ? [0, 0, 0] : gray(60 + 140 * r(), r))),
  medianZeroBacklit: analyzed(W, H, 9, (_x, y, r) => (y >= H * 0.45 ? [0, 0, 0] : gray(225 + 24 * r(), r))),
  blueCast: analyzed(W, H, 10, (_x, _y, r) => { const v = 90 + 125 * r(); return [v * 0.89, v * 0.925, v] }),
  mildWarmCast: analyzed(W, H, 11, (_x, _y, r) => { const v = 90 + 140 * r(); return [v, v * 0.955, v * 0.92] }),
  tilt3: tilted(3),
  tiltMinus2: tilted(-2),
  tilt8: tilted(8),
  tiltShortSpan: tilted(3, 0.62),
  allBlack: analyzed(W, H, 12, () => [0, 0, 0]),
  allWhite: analyzed(W, H, 13, () => [255, 255, 255]),
  tiny: analyzed(4, 4, 14, (_x, _y, r) => [255 * r(), 255 * r(), 255 * r()]),
  onePixelWide: analyzed(2, 2, 20, (_x, y) => (y ? [10, 10, 10] : [240, 240, 240])),
  vivid: analyzed(W, H, 15, (_x, _y, r) => { const k = (r() * 3) | 0, v = 120 + 100 * r(); return k === 0 ? [v, 20, 30] : k === 1 ? [20, v, 40] : [30, 40, v] }),
  sea: analyzed(W, H, 16, (_x, y, r) => { const v = 90 + 120 * r(); return y < H / 2 ? [v * 0.3, v * 0.75, v] : [v * 0.25, v * 0.8, v * 0.85] }),
  seaAndSand: analyzed(W, H, 17, (_x, y, r) => { const v = 90 + 120 * r(); return y < H * 0.7 ? [v * 0.3, v * 0.75, v] : [v, v * 0.7, v * 0.4] }),
  forest: analyzed(W, H, 18, (_x, _y, r) => { const v = 60 + 120 * r(); return [v * 0.45, v, v * 0.3] }),
  hazyWarm: analyzed(W, H, 19, (_x, _y, r) => { const v = 95 + 70 * r(); return [v + 30 * r(), v, v - 10 * r()] }),
}

/* ---------- inputs: analyses built by hand, to sit exactly on a threshold ---------- */

/** hist and percentiles derived from a list of pixel luminances the way analyze() does it (gray pixels, so max channel = luminance). */
function handAnalysis(lums: number[], over: Partial<Analysis> = {}): Analysis {
  const n = lums.length, hist = new Float64Array(256), histMx = new Float64Array(256)
  for (const Y of lums) { hist[Math.min(255, Y | 0)]++; histMx[Math.min(255, Math.round(Y))]++ }
  const q = (v: number): number => oracle.percentile(hist, n, v)
  return {
    hist, n,
    p: { pMx: oracle.percentile(histMx, n, 0.995), p005: q(0.005), p10: q(0.1), p50: q(0.5), p90: q(0.9), p95: q(0.95), p995: q(0.995) },
    clipHi: 0, sat: 0.3, hues: { aqua: 0.2, green: 0.2, warm: 0.2, chroma: 0.5 }, wbEst: null, pal: [],
    horizon: { found: false }, subject: { x: 0.5, y: 0.5, strong: false, box: null },
    sal: { w: 1, h: 1, I: new Float64Array(4), tot: 0 }, crops: [],
    ...over,
  }
}
const ramp = (lo: number, hi: number, n = 400): number[] => Array.from({ length: n }, (_, i) => lo + (hi - lo) * i / (n - 1))
const MID = ramp(2, 236).concat(ramp(237, 252, 8)) // well exposed, full range: no tone fix of its own
const hz = (deg: number, span: number): Horizon => ({ found: true, deg, pos: 0.5, conf: 2, span })
const hues = (aqua: number, green: number, warm: number, chroma = 0.5): Hues => ({ aqua, green, warm, chroma })

const HAND: Record<string, Analysis> = {
  wellExposed: handAnalysis(MID),
  liftedBlacksOnly: handAnalysis(ramp(40, 250)),
  lowWhitesOnly: handAnalysis(ramp(2, 200)),
  foggyNight: handAnalysis(ramp(18, 48)),
  duskLiftedBlacks: handAnalysis(ramp(60, 180), { hues: hues(0, 0.1, 0.9) }),
  duskDark: handAnalysis(ramp(30, 120), { hues: hues(0, 0.1, 0.9) }),
  nearFlat11: handAnalysis(ramp(120, 131.99)),
  nearFlat12: handAnalysis(ramp(120, 132.99)),
  veryBright: handAnalysis(ramp(200, 255)),
  clip020: handAnalysis(MID, { clipHi: 0.02 }),
  clip021: handAnalysis(MID, { clipHi: 0.021 }),
  horizon039: handAnalysis(MID, { horizon: hz(0.39, 0.9) }),
  horizon040: handAnalysis(MID, { horizon: hz(-0.4, 0.9) }),
  horizon32: handAnalysis(MID, { horizon: hz(3.2, 0.9) }),
  horizon5: handAnalysis(MID, { horizon: hz(5, 0.9) }),
  horizon501: handAnalysis(MID, { horizon: hz(5.01, 0.9) }),
  horizonMinus73: handAnalysis(MID, { horizon: hz(-7.3, 0.95) }),
  horizonSpan06: handAnalysis(MID, { horizon: hz(2.1, 0.6) }),
  horizonSpan07: handAnalysis(MID, { horizon: hz(2.1, 0.7) }),
  horizon20: handAnalysis(MID, { horizon: hz(20, 0.9) }),
  horizonMinus20: handAnalysis(MID, { horizon: hz(-20, 0.9) }),
  horizonNotFound: handAnalysis(MID, { horizon: { found: false, deg: 3, pos: 0.5, conf: 0.4, span: 0.9 } }),
  wbT9: handAnalysis(MID, { wbEst: { t: 9, n: 0 } }),
  wbT91: handAnalysis(MID, { wbEst: { t: 9.1, n: 0 } }),
  wbT121: handAnalysis(MID, { wbEst: { t: 12.1, n: 0 } }),
  wbTMinus91: handAnalysis(MID, { wbEst: { t: -9.1, n: 0 } }),
  wbWarmAndGreen: handAnalysis(MID, { wbEst: { t: -40, n: 30 } }),
  wbN12: handAnalysis(MID, { wbEst: { t: 0, n: 12 } }),
  wbN121: handAnalysis(MID, { wbEst: { t: 0, n: 12.1 } }),
  wbN161: handAnalysis(MID, { wbEst: { t: 0, n: 16.1 } }),
  wbNMinus13: handAnalysis(MID, { wbEst: { t: 0, n: -13 } }),
  wbNMinus161: handAnalysis(MID, { wbEst: { t: 3, n: -16.1 } }),
  wbHuge: handAnalysis(MID, { wbEst: { t: 100, n: -100 } }),
  wbOnSunset: handAnalysis(ramp(30, 200), { wbEst: { t: 30, n: 0 }, hues: hues(0, 0, 1) }),
  sat019: handAnalysis(MID, { sat: 0.19, hues: hues(0.2, 0.2, 0.2, 0.06) }),
  sat019Mono: handAnalysis(MID, { sat: 0.19, hues: hues(0.2, 0.2, 0.2, 0.05) }),
  sat0: handAnalysis(MID, { sat: 0, hues: hues(0.2, 0.2, 0.2, 0.3) }),
  sat062: handAnalysis(MID, { sat: 0.62 }),
  sat063: handAnalysis(MID, { sat: 0.63 }),
  whyDuo: handAnalysis(MID, { hues: hues(0.5, 0.1, 0.13) }),
  whyAqua: handAnalysis(MID, { hues: hues(0.5, 0.1, 0.12) }),
  whyGreen: handAnalysis(MID, { hues: hues(0.45, 0.41, 0.1) }),
  whyMono: handAnalysis(MID, { hues: hues(0, 0, 0, 0.049) }),
  whyMixed: handAnalysis(MID, { hues: hues(0.3, 0.4, 0.3) }),
  everything: handAnalysis(ramp(30, 110).concat(ramp(236, 252, 60)), { clipHi: 0.05, sat: 0.1, wbEst: { t: 25, n: 20 }, horizon: hz(-2.6, 0.8) }),
}

/** Random but plausible analyses: a mixture of up to three luminance bands plus random measurements. */
function randomAnalysis(seed: number): Analysis {
  const r = lcg(seed), lums: number[] = []
  for (let b = 0, bands = 1 + ((r() * 3) | 0); b < bands; b++) {
    const lo = r() * 255, hi = lo + r() * (255 - lo), n = 20 + ((r() * 400) | 0)
    for (let i = 0; i < n; i++) lums.push(lo + (hi - lo) * r())
  }
  const a = r(), g = r() * (1 - a)
  return handAnalysis(lums, {
    clipHi: r() < 0.6 ? 0 : r() * 0.08,
    sat: r(),
    hues: hues(a, g, 1 - a - g, r() < 0.2 ? r() * 0.1 : r()),
    wbEst: r() < 0.3 ? null : { t: (r() - 0.5) * 80, n: (r() - 0.5) * 60 },
    horizon: r() < 0.4 ? { found: false } : hz((r() - 0.5) * 24, 0.5 + r() * 0.5),
  })
}
const FUZZ = Array.from({ length: 200 }, (_, i) => randomAnalysis(1000 + i))

const ALL: [string, Analysis][] = [...Object.entries(SCENES), ...Object.entries(HAND)]

/* ---------- driving both implementations through the same edits ---------- */

type Op =
  | { t: 'toggle' | 'force'; id: FixId }
  | { t: 'fixAll' | 'undoAll' | 'button' | 'defaults' | 'resize' }
  | { t: 'angle'; v: number }
  | { t: 'subj'; v: { x: number; y: number } | null }
  | { t: 'look'; id: LookId; amt: number }
  | { t: 'adjust'; key: ParamKey; v: number }

function apply(api: Api, ph: PhotoState, op: Op): void {
  const base = ph.base as Base
  switch (op.t) {
    case 'toggle': { // what the switch in the panel does
      const f = base.fixes.find((x) => x.id === op.id)
      if (!f) return
      const on = api.fixOn(ph, f)
      if (f.id === 'level') { ph.angle = on ? 0 : (f.angle as number); ph.subj = null } else { ph.fix[f.id] = !on; api.resize(ph) }
      return
    }
    case 'force': ph.fix[op.id] = !ph.fix[op.id]; api.resize(ph); return // a switch left on for a fix that is no longer offered
    case 'fixAll': api.setFixes(ph, true); return
    case 'undoAll': api.setFixes(ph, false); return
    case 'button': api.setFixes(ph, base.fixes.some((f) => api.needsFix(ph, f))); return // what the Fix all button does
    case 'defaults': api.applyDefaults(ph); return
    case 'resize': api.resize(ph); return
    case 'angle': ph.angle = op.v; ph.subj = null; return
    case 'subj': ph.subj = op.v; return
    case 'look': ph.look = op.id; ph.lookAmt = op.amt; return
    case 'adjust': ph.adjust[op.key] = op.v; return
  }
}

/** Everything observable about the two photos must match; returns '' or the first difference. */
function compare(a: PhotoState, b: PhotoState, an: Analysis): string {
  const ba = a.base as Base, bb = b.base as Base
  if (ba.stats !== an || bb.stats !== an || a.an !== an || b.an !== an) return 'the analysis object was replaced'
  let d = firstDiff(a, b)
  if (d) return d
  if ((d = firstDiff(mine.finalParams(a), oracle.finalParams(b), 'finalParams'))) return d
  if ((d = firstDiff(mine.layers(a), oracle.layers(b), 'layers'))) return d
  if ((d = firstDiff(mine.finalParams(a, 'tealorange', 35), oracle.finalParams(b, 'tealorange', 35), 'finalParams(tealorange,35)'))) return d
  if ((d = firstDiff(mine.finalParams(a, 'bw'), oracle.finalParams(b, 'bw'), 'finalParams(bw)'))) return d
  if (mine.anKeyOf(a) !== oracle.anKeyOf(b)) return `anKeyOf: ${mine.anKeyOf(a)} vs ${oracle.anKeyOf(b)}`
  for (let i = 0; i < ba.fixes.length; i++) {
    const fa = ba.fixes[i], fb = bb.fixes[i]
    if (mine.fixOn(a, fa) !== oracle.fixOn(b, fb)) return `fixOn(${fa.id})`
    if (mine.needsFix(a, fa) !== oracle.needsFix(b, fb)) return `needsFix(${fa.id})`
  }
  return ''
}

function script(seed: number): Op[] {
  const r = lcg(seed), pick = <T,>(xs: readonly T[]): T => xs[(r() * xs.length) | 0]
  const ops: Op[] = []
  for (const id of FIX_IDS) ops.push({ t: 'toggle', id })
  for (const id of FIX_IDS.slice().reverse()) ops.push({ t: 'toggle', id })
  ops.push({ t: 'fixAll' }, { t: 'fixAll' }, { t: 'undoAll' }, { t: 'undoAll' })
  ops.push({ t: 'toggle', id: 'brighten' }, { t: 'toggle', id: 'darken' }, { t: 'fixAll' }, { t: 'toggle', id: 'haze' }, { t: 'button' }, { t: 'button' })
  ops.push({ t: 'angle', v: 1.3 }, { t: 'fixAll' }, { t: 'undoAll' }, { t: 'angle', v: 0 })
  ops.push({ t: 'look', id: 'golden', amt: 85 }, { t: 'adjust', key: 'exposure', v: 100 }, { t: 'adjust', key: 'shAmt', v: 40 }, { t: 'subj', v: { x: 0.31234, y: 0.7 } }, { t: 'fixAll' }, { t: 'defaults' })
  for (const id of FIX_IDS) ops.push({ t: 'force', id })
  ops.push({ t: 'fixAll' }, { t: 'undoAll' }, { t: 'defaults' })
  for (let i = 0; i < 60; i++) {
    const k = r()
    if (k < 0.4) ops.push({ t: 'toggle', id: pick(FIX_IDS) })
    else if (k < 0.48) ops.push({ t: 'force', id: pick(FIX_IDS) })
    else if (k < 0.58) ops.push({ t: 'fixAll' })
    else if (k < 0.66) ops.push({ t: 'undoAll' })
    else if (k < 0.72) ops.push({ t: 'button' })
    else if (k < 0.76) ops.push({ t: 'defaults' })
    else if (k < 0.8) ops.push({ t: 'resize' })
    else if (k < 0.85) ops.push({ t: 'angle', v: Math.round((r() - 0.5) * 300) / 10 })
    else if (k < 0.88) ops.push({ t: 'subj', v: r() < 0.3 ? null : { x: r(), y: r() } })
    else if (k < 0.94) ops.push({ t: 'look', id: pick(LOOK_IDS), amt: Math.round(r() * 100) })
    else ops.push({ t: 'adjust', key: pick(KEYS), v: Math.round((r() - 0.5) * 240) })
  }
  return ops
}

/** Runs the script through both implementations; returns the first step that differs, or ''. */
function drive(an: Analysis, ops: Op[]): string {
  const a: PhotoState = { ...photo(7), angle: 3, subj: { x: 0.2, y: 0.4 }, fix: { haze: true, darken: true }, look: 'film', lookAmt: 40, aspect: '1:1', crop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 } }
  const b: PhotoState = structuredClone(a)
  mine.initPhotoFrom(a, an); oracle.initPhotoFrom(b, an)
  let d = compare(a, b, an)
  if (d) return `after init: ${d}`
  for (let i = 0; i < ops.length; i++) {
    apply(mine, a, ops[i]); apply(oracle, b, ops[i])
    if ((d = compare(a, b, an))) return `after step ${i} ${JSON.stringify(ops[i])}: ${d}`
  }
  return ''
}

const fresh = (an: Analysis): PhotoState => { const ph = photo(); mine.initPhotoFrom(ph, an); return ph }
const fixesOf = (ph: PhotoState): Fix[] => (ph.base as Base).fixes
const fixOf = (ph: PhotoState, id: FixId): Fix | undefined => fixesOf(ph).find((f) => f.id === id)
const ids = (ph: PhotoState): string => fixesOf(ph).map((f) => f.id + (f.on ? '+' : '-')).join(' ')

/* ---------- parity ---------- */

describe('suggestTone and makeBase match the original', () => {
  it.each(ALL)('%s, for every state of the tone chain', (_name, an) => {
    for (const st of STATES) {
      expect(firstDiff(mine.suggestTone(an, st), oracle.suggestTone(an, st)), `suggestTone ${JSON.stringify(st)}`).toBe('')
      const m = mine.makeBase(an, st), o = oracle.makeBase(an, st)
      expect(m.stats).toBe(an)
      expect(firstDiff(m, o), `makeBase ${JSON.stringify(st)}`).toBe('')
    }
  })

  it('200 random analyses', () => {
    for (let i = 0; i < FUZZ.length; i++) for (const st of STATES) {
      expect(firstDiff(mine.suggestTone(FUZZ[i], st), oracle.suggestTone(FUZZ[i], st)), `suggestTone #${i} ${JSON.stringify(st)}`).toBe('')
      expect(firstDiff(mine.makeBase(FUZZ[i], st), oracle.makeBase(FUZZ[i], st)), `makeBase #${i} ${JSON.stringify(st)}`).toBe('')
    }
  })

  it('does not change the analysis it reads', () => {
    for (const [, an] of ALL) {
      const before = structuredClone(an)
      for (const st of STATES) mine.makeBase(an, st)
      mine.setFixes(fresh(an), true)
      expect(firstDiff(an, before)).toBe('')
    }
  })
})

describe('the same edits give the same photo and the same final sliders', () => {
  it.each(ALL)('%s', (name, an) => {
    expect(drive(an, script(name.length * 131 + 17))).toBe('')
  })

  it('60 random analyses', () => {
    for (let i = 0; i < 60; i++) expect(drive(FUZZ[i], script(5000 + i)), `#${i}`).toBe('')
  }, 60_000)
})

/* ---------- the inputs really are what their names say ---------- */

describe('each scene triggers the rule it is named for', () => {
  const base = (name: string): Base => mine.makeBase(SCENES[name] ?? HAND[name], STATES[0])

  it('dark: brighten is recommended, and it is not a night scene', () => {
    const b = base('dark')
    expect(b.m.tone.night).toBe(false)
    expect(b.fixes[0]).toEqual({ id: 'brighten', p: { exposure: b.m.tone.exposure }, on: true })
    expect(b.m.tone.exposure).toBeGreaterThan(15)
  })
  it('bright and unclipped: darken is offered but left off, and so is highlights when there is nothing clipped', () => {
    const b = base('brightUnclipped')
    expect(b.stats.clipHi).toBe(0)
    expect(b.m.tone.optional).toBe(true)
    expect(b.fixes[0]).toEqual({ id: 'darken', p: { exposure: -30 }, on: false })
    expect(base('veryBright').fixes.find((f) => f.id === 'highlights')?.on).toBe(false)
  })
  it('bright with blown highlights: highlights is recommended, darken still is not', () => {
    const b = base('brightBlown')
    expect(b.stats.clipHi).toBeGreaterThan(0.02)
    expect(b.fixes.find((f) => f.id === 'darken')?.on).toBe(false)
    expect(b.fixes.find((f) => f.id === 'highlights')?.on).toBe(true)
    expect(base('allWhite').fixes).toEqual([{ id: 'highlights', p: { highlights: -30 }, on: true }])
    expect(base('clip020').fixes.some((f) => f.id === 'highlights')).toBe(false)
    expect(base('clip021').fixes.find((f) => f.id === 'highlights')).toEqual({ id: 'highlights', p: { highlights: -30 }, on: true })
  })
  it('night: the lift is held to 15 and shadows are left alone', () => {
    const b = base('night')
    expect(b.m.tone.night).toBe(true)
    expect(b.m.tone.exposure).toBe(15)
    expect(b.fixes.some((f) => f.id === 'shadows' || f.id === 'haze')).toBe(false)
    expect(base('foggyNight').m.tone.night).toBe(true)
  })
  it('backlit daylight: a dark median with a big lit area is not night', () => {
    const t = base('backlitDaylight').m.tone
    expect(t.med).toBeLessThan(0.2)
    expect(t.backlit).toBe(true)
    expect(t.night).toBe(false)
    expect(t.shadows).toBeGreaterThan(0)
  })
  it('sunset: warm hues above 0.5 with a low median keep the mood (small lift, no cast fix, golden style)', () => {
    const b = base('sunset')
    expect(b.stats.hues.warm).toBeGreaterThan(0.5)
    expect(b.m.tone.med).toBeLessThan(0.55)
    expect(b.m.tone.dusk).toBe(true)
    expect(b.m.sunset).toBe(true)
    expect(b.look).toBe('golden')
    expect(base('duskDark').m.tone.exposure).toBe(15)
    expect(base('wbOnSunset').fixes.some((f) => f.id.startsWith('cast'))).toBe(false)
    expect(base('duskLiftedBlacks').m.tone.blacks).toBeUndefined() // the black point gave way to the held lift
  })
  it('flat gray: nothing to stretch, nothing offered', () => {
    const b = base('flatGray')
    expect(b.fixes).toEqual([])
    expect(Object.keys(b.m.tone)).toEqual(['dusk', 'med', 'night', 'backlit', 'lo', 'hi', 'fracHi', 'fracLo'])
    expect(HAND.nearFlat11.p.p995 - HAND.nearFlat11.p.p005).toBe(11)
    expect(base('nearFlat11').fixes).toEqual([])
    expect(HAND.nearFlat12.p.p995 - HAND.nearFlat12.p.p005).toBe(12)
    expect(base('nearFlat12').fixes.length).toBeGreaterThan(0)
    expect(base('allBlack').fixes).toEqual([])
  })
  it('median luminance 0: no exposure can move it, so none is offered', () => {
    for (const name of ['medianZero', 'medianZeroBacklit']) {
      const t = base(name).m.tone
      expect(t.med).toBe(0)
      expect(t.exposure).toBeUndefined()
    }
    expect(base('medianZero').m.tone.night).toBe(true)
    expect(base('medianZeroBacklit').m.tone.night).toBe(false)
  })
  it('blue cast: recommended', () => {
    const b = base('blueCast'), f = b.fixes.find((x) => x.id === 'castBlue')
    expect(b.stats.wbEst?.t).toBeGreaterThan(12)
    expect(f?.on).toBe(true)
    expect(f?.p?.temp).toBeGreaterThan(0)
    expect(base('wbT91').fixes.find((x) => x.id === 'castBlue')).toEqual({ id: 'castBlue', p: { temp: 6 }, on: false })
    expect(base('wbT9').fixes).toEqual([])
  })
  it('mild warm cast: offered but left off', () => {
    const f = base('mildWarmCast').fixes.find((x) => x.id === 'castYellow')
    expect(f?.on).toBe(false)
    expect(f?.p?.temp).toBeLessThan(0)
    expect(base('wbWarmAndGreen').fixes.find((x) => x.id === 'castYellow')).toEqual({ id: 'castYellow', p: { temp: -28, tint: 21 }, on: false })
    expect(base('wbN121').fixes.find((x) => x.id === 'castGreen')?.on).toBe(false)
    expect(base('wbN161').fixes.find((x) => x.id === 'castGreen')?.on).toBe(true)
    expect(base('wbNMinus161').fixes.find((x) => x.id === 'castMagenta')?.on).toBe(true)
  })
  it('tilted horizon: recommended up to 5 degrees across the frame, offered beyond that or on a short line', () => {
    const level = (name: string): Fix | undefined => base(name).fixes.find((f) => f.id === 'level')
    expect(level('tilt3')).toEqual({ id: 'level', angle: -3, weak: false, on: true })
    expect(level('tiltMinus2')).toEqual({ id: 'level', angle: 2, weak: false, on: true })
    expect(level('tilt8')).toEqual({ id: 'level', angle: -8, weak: false, on: false })
    const short = level('tiltShortSpan')
    expect(SCENES.tiltShortSpan.horizon.span).toBeLessThan(0.7)
    expect(short?.weak).toBe(true)
    expect(short?.on).toBe(false)
    expect(level('horizon039')).toBeUndefined()
    expect(level('horizon5')?.on).toBe(true)
    expect(level('horizon501')?.on).toBe(false)
    expect(level('horizonSpan06')).toEqual({ id: 'level', angle: -2.1, weak: true, on: false })
    expect(level('horizonSpan07')).toEqual({ id: 'level', angle: -2.1, weak: false, on: true })
    expect(level('horizon20')?.angle).toBe(-15)
    expect(level('horizonMinus20')?.angle).toBe(15)
    expect(level('horizonNotFound')).toBeUndefined()
  })
  it('colour strength and suggested style', () => {
    expect(base('sat019').fixes).toEqual([{ id: 'richer', p: { vibrance: 22 }, on: true }])
    expect(base('sat0').fixes).toEqual([{ id: 'richer', p: { vibrance: 28 }, on: true }])
    expect(base('sat019Mono').fixes).toEqual([])
    expect(base('sat063').fixes).toEqual([{ id: 'calmer', p: { saturation: -10 }, on: true }])
    expect(base('sat062').fixes).toEqual([])
    expect(['whyDuo', 'whyAqua', 'whyGreen', 'whyMono', 'whyMixed', 'sea', 'seaAndSand', 'forest'].map((n) => base(n).look))
      .toEqual(['tealorange', 'clear', 'jungle', 'bw', 'film', 'clear', 'tealorange', 'jungle'])
  })
  it('a lifted black point alone is corrected only partly', () => {
    expect(base('liftedBlacksOnly').fixes).toEqual([{ id: 'haze', p: { blacks: -30 }, on: true }])
    expect(base('wellExposed').fixes).toEqual([])
  })
})

/* ---------- the rules of Fix all, asserted directly ---------- */

describe('Fix all and Undo all', () => {
  it.each(ALL)('%s: Fix all then Undo all returns to no fixes', (_name, an) => {
    const ph = fresh(an), before = structuredClone({ fixes: fixesOf(ph), m: (ph.base as Base).m }), sliders = mine.finalParams(ph)
    const wanted = fixesOf(ph).filter((f) => f.on).map((f) => f.id)
    mine.setFixes(ph, true)
    for (const id of wanted) expect(id === 'level' ? ph.angle !== 0 : ph.fix[id], `${id} was switched on`).toBe(true)
    expect(fixesOf(ph).some((f) => mine.needsFix(ph, f))).toBe(false)
    mine.setFixes(ph, false)
    expect(ph.fix).toEqual({})
    expect(ph.angle).toBe(0)
    expect(fixesOf(ph).some((f) => mine.fixOn(ph, f))).toBe(false)
    expect(firstDiff({ fixes: fixesOf(ph), m: (ph.base as Base).m }, before)).toBe('')
    expect(firstDiff(mine.finalParams(ph), sliders)).toBe('')
    expect(firstDiff(mine.finalParams(ph), { ...DEF, shT: [[DEF.shHue, DEF.shAmt]], hiT: [[DEF.hiHue, DEF.hiAmt]] })).toBe('')
  })

  it('Fix all then Undo all returns to no fixes on 200 random analyses', () => {
    for (const an of FUZZ) {
      const ph = fresh(an), before = ids(ph)
      mine.setFixes(ph, true); mine.setFixes(ph, false)
      expect(ph.fix).toEqual({})
      expect(ph.angle).toBe(0)
      expect(ids(ph)).toBe(before)
    }
  })

  it('darken is never switched on by Fix all', () => {
    let offered = 0
    for (const an of [...ALL.map(([, a]) => a), ...FUZZ]) {
      const ph = fresh(an)
      if (fixOf(ph, 'darken')) offered++
      mine.setFixes(ph, true)
      expect(ph.fix.darken).toBeUndefined()
      const f = fixOf(ph, 'darken')
      if (f) { expect(f.on).toBe(false); expect(mine.needsFix(ph, f)).toBe(false) }
      /* not even when other switches were set by hand first */
      mine.setFixes(ph, false)
      for (const id of ['haze', 'highlights', 'shadows'] as const) { ph.fix[id] = true; mine.resize(ph) }
      mine.setFixes(ph, true)
      expect(ph.fix.darken).toBeUndefined()
    }
    expect(offered).toBeGreaterThan(20)
    for (const name of ['brightUnclipped', 'brightBlown', 'tilt3']) expect(fixOf(fresh(SCENES[name]), 'darken'), name).toBeDefined()
  })

  it('darken switched on by hand stays on through Fix all, and Undo all switches it off', () => {
    const ph = fresh(SCENES.brightBlown)
    ph.fix.darken = true; mine.resize(ph)
    mine.setFixes(ph, true)
    expect(ph.fix.darken).toBe(true)
    expect(mine.finalParams(ph).exposure).toBe(-30)
    mine.setFixes(ph, false)
    expect(ph.fix).toEqual({})
  })

  it('a hand-set straighten angle survives Fix all', () => {
    for (const an of [SCENES.tilt3, SCENES.tiltMinus2, HAND.horizon32, HAND.everything]) {
      const ph = fresh(an), level = fixOf(ph, 'level') as Fix
      expect(level.on).toBe(true)
      expect(mine.needsFix(ph, level)).toBe(true)
      ph.angle = 1.3
      expect(mine.needsFix(ph, level)).toBe(false) // set by hand counts as handled
      expect(mine.fixOn(ph, level)).toBe(false)
      mine.setFixes(ph, true)
      expect(ph.angle).toBe(1.3)
      mine.setFixes(ph, false) // and Undo all only takes back an angle that Fix all set
      expect(ph.angle).toBe(1.3)
    }
  })

  it('Fix all straightens a trusted horizon and leaves an untrusted one alone', () => {
    const yes = fresh(SCENES.tilt3), far = fresh(SCENES.tilt8), short = fresh(SCENES.tiltShortSpan)
    for (const ph of [yes, far, short]) mine.setFixes(ph, true)
    expect(yes.angle).toBe(-3)
    expect(far.angle).toBe(0)
    expect(short.angle).toBe(0)
  })

  it('a fix that only appears once an earlier one is on is picked up by the same Fix all', () => {
    let later = 0
    for (const an of [...ALL.map(([, a]) => a), ...FUZZ]) {
      const ph = fresh(an), first = new Set(fixesOf(ph).filter((f) => f.on).map((f) => f.id))
      mine.setFixes(ph, true)
      const late = fixesOf(ph).filter((f) => f.on && !first.has(f.id))
      later += late.length
      for (const f of late) expect(mine.fixOn(ph, f), f.id).toBe(true)
      expect(fixesOf(ph).some((f) => mine.needsFix(ph, f))).toBe(false)
    }
    expect(later).toBeGreaterThan(0)
  })

  it('the tone fixes are re-measured for the switches that are on', () => {
    const ph = fresh(SCENES.dark), haze0 = structuredClone(fixOf(ph, 'haze'))
    ph.fix.brighten = true; mine.resize(ph)
    expect(firstDiff(fixOf(ph, 'haze'), haze0)).not.toBe('')
    expect(firstDiff((ph.base as Base).m.tone, mine.suggestTone(SCENES.dark, { exp: true, lev: false }))).toBe('')
    ph.fix.haze = true; mine.resize(ph)
    expect(firstDiff((ph.base as Base).m.tone, mine.suggestTone(SCENES.dark, { exp: true, lev: true }))).toBe('')
  })
})

describe('applyDefaults and initPhotoFrom', () => {
  it('reset everything the rules own and correct nothing', () => {
    const an = HAND.everything, ph = fresh(an)
    mine.setFixes(ph, true)
    Object.assign(ph, { look: 'film', lookAmt: 12, aspect: '4:5', crop: { x: 0.2, y: 0.2, w: 0.4, h: 0.5 }, subj: { x: 0.1, y: 0.9 } })
    ph.adjust.exposure = 44
    const adjust = ph.adjust
    mine.applyDefaults(ph)
    expect(firstDiff(ph, fresh(an))).toBe('')
    expect(ph.adjust).not.toBe(adjust)
    expect(ph.adjust).not.toBe(DEF)
    expect(ph.crop).not.toBe(FULL)
    expect(fixesOf(ph).length).toBeGreaterThan(3)
    expect(fixesOf(ph).some((f) => mine.fixOn(ph, f))).toBe(false)
  })

  it('initPhotoFrom records the analysis and the frame it was measured on', () => {
    const ph: PhotoState = { ...photo(42), angle: 4, subj: { x: 0.3, y: 0.3 } }
    mine.initPhotoFrom(ph, SCENES.dark)
    expect(ph.an).toBe(SCENES.dark)
    expect(ph.anKey).toBe('42|0|')
    expect(ph.base?.stats).toBe(SCENES.dark)
  })

  it('anKeyOf changes with the angle and the chosen subject', () => {
    for (const [angle, subj] of [[0, null], [-2.5, null], [1.25, { x: 0.12345, y: 0.5 }], [0, { x: 1, y: 0 }], [15, { x: 0.0004, y: 0.9996 }]] as const) {
      const ph = { ...photo(9), angle, subj }
      expect(mine.anKeyOf(ph)).toBe(oracle.anKeyOf(ph))
    }
    expect(mine.anKeyOf({ ...photo(3), angle: 1.5, subj: { x: 0.12345, y: 0.5 } })).toBe('3|1.5|0.123,0.500')
  })

  it('resize and setFixes on a photo that was never measured fail as the original does', () => {
    expect(() => mine.resize(photo())).toThrow(TypeError)
    expect(() => oracle.resize(photo())).toThrow(TypeError)
    expect(() => mine.setFixes(photo(), true)).toThrow(TypeError)
    expect(() => mine.setFixes(photo(), false)).toThrow(TypeError)
  })
})

describe('layers and finalParams', () => {
  const both = (ph: PhotoState, lookId?: LookId | null, amt?: number | null): string =>
    firstDiff(mine.layers(ph, lookId, amt), oracle.layers(structuredClone(ph), lookId, amt), 'layers') ||
    firstDiff(mine.finalParams(ph, lookId, amt), oracle.finalParams(structuredClone(ph), lookId, amt), 'finalParams')

  it('every style at every strength, on a photo with and without fixes, measured or not', () => {
    const plain = photo(), fixed = fresh(HAND.everything)
    mine.setFixes(fixed, true)
    for (const ph of [plain, fresh(SCENES.dark), fixed]) for (const id of LOOK_IDS) for (const amt of [0, 1, 35, 70, 100, 200, -20, 0.5]) {
      ph.look = id; ph.lookAmt = amt
      expect(both(ph), `${id} at ${amt}`).toBe('')
      expect(both(ph, 'film'), `film over ${id}`).toBe('')
      expect(both(ph, null, null)).toBe('')
      expect(both(ph, id, 100 - amt)).toBe('')
      expect(both(ph, undefined, 55)).toBe('')
      expect(both(ph, 'no-such-style' as LookId, 80)).toBe('')
    }
  })

  it('extreme and random slider values', () => {
    const r = lcg(77), ph = fresh(HAND.everything)
    mine.setFixes(ph, true)
    for (const v of [-100, 100, -1000, 1000, 0]) {
      for (const k of KEYS) ph.adjust[k] = v
      for (const id of LOOK_IDS) expect(both(ph, id, 100), `${id}, all sliders at ${v}`).toBe('')
    }
    for (let i = 0; i < 300; i++) {
      for (const k of KEYS) ph.adjust[k] = Math.round((r() - 0.5) * 400) / (r() < 0.5 ? 1 : 10)
      ph.look = LOOK_IDS[(r() * LOOK_IDS.length) | 0]; ph.lookAmt = Math.round(r() * 100)
      expect(both(ph), `#${i}`).toBe('')
    }
  })

  it('a black-and-white style is black and white at any strength', () => {
    const ph = photo()
    for (const amt of [1, 10, 70, 100]) {
      expect(mine.layers(ph, 'bw', amt).add.saturation).toBe(-100)
      expect(mine.finalParams(ph, 'bw', amt).saturation).toBe(-100)
    }
    expect(mine.finalParams(ph, 'bw', 0).saturation).toBe(0)
  })

  it('split-toning stays as layers: the sliders keep their own tint and the style adds its own', () => {
    const ph = photo()
    ph.adjust.shHue = 200; ph.adjust.shAmt = 30; ph.adjust.hiHue = 50; ph.adjust.hiAmt = 10
    const P = mine.finalParams(ph, 'tealorange', 50)
    expect(P.shT).toEqual([[200, 30], [190, 12]])
    expect(P.hiT).toEqual([[50, 10], [38, 11]])
    expect([P.shHue, P.shAmt, P.hiHue, P.hiAmt]).toEqual([200, 30, 50, 10])
    expect(mine.finalParams(ph, 'clear', 50).shT).toEqual([[200, 30]])
    expect(mine.finalParams(ph).shT).toEqual([[200, 30]])
  })

  it('does not change the photo or its sliders', () => {
    const ph = fresh(HAND.everything)
    mine.setFixes(ph, true)
    ph.look = 'golden'
    const before = structuredClone(ph)
    mine.finalParams(ph); mine.layers(ph); mine.finalParams(ph, 'bw', 100)
    expect(firstDiff(ph, before)).toBe('')
  })
})
