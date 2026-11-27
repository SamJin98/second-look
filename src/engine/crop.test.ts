import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { cropFor, growBox, integral, rsum, scoreCrop, suggestCrops } from './crop'
import type { Box, CropInput, CropScore, CropShape, CropSuggestion, Horizon, Rect, Saliency } from './types'

interface Size { w: number; h: number }
interface Oracle {
  integral(a: ArrayLike<number>, W: number, H: number): Float64Array
  rsum(I: ArrayLike<number>, W: number, x0: number, y0: number, x1: number, y1: number): number
  scoreCrop(an: CropInput, r: Rect): CropScore
  growBox(cm: ArrayLike<number>, sw: number, sh: number, sx: number, sy: number, lenient?: boolean): Box | null
  cropFor(an: CropInput, ph: Size, key: CropShape): Rect
  suggestCrops(an: CropInput, ph: Size): CropSuggestion[]
}
const oracle: Oracle = createRequire(import.meta.url)('../../legacy/oracle.cjs')

function lcg(seed: number): () => number {
  let s = seed >>> 0
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}

const KEYS: CropShape[] = ['tight', '1:1', '4:5', '3:4', '3:2', '16:9', '9:16']
const RATIO: Record<Exclude<CropShape, 'tight'>, number> = { '1:1': 1, '4:5': 4 / 5, '3:4': 3 / 4, '3:2': 3 / 2, '16:9': 16 / 9, '9:16': 9 / 16 }
const PHOTOS: Record<string, Size> = {
  landscape: { w: 4000, h: 3000 },
  portrait: { w: 3000, h: 4000 },
  square: { w: 3000, h: 3000 },
  wide: { w: 3840, h: 2160 },
}
const EPS = 1e-12

/** '' when both are the same numbers field for field (NaN equals NaN, +0 differs from -0). */
function diffFields(a: object | null, b: object | null): string {
  if (a === null || b === null) return a === b ? '' : `${JSON.stringify(a)} vs ${JSON.stringify(b)}`
  const ka = Object.keys(a).sort(), kb = Object.keys(b).sort()
  if (ka.join() !== kb.join()) return `keys ${ka} vs ${kb}`
  for (const k of ka) {
    const x = (a as Record<string, unknown>)[k], y = (b as Record<string, unknown>)[k]
    if (!Object.is(x, y)) return `${k}: ${x} vs ${y}`
  }
  return ''
}
function diffArrays(a: ArrayLike<number>, b: ArrayLike<number>): string {
  if (a.length !== b.length) return `length ${a.length} vs ${b.length}`
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return `[${i}] ${a[i]} vs ${b[i]}`
  return ''
}

type MapKind = 'noise' | 'blobs' | 'black' | 'white' | 'gradient'
function makeMap(rnd: () => number, w: number, h: number, kind: MapKind): Float32Array {
  const a = new Float32Array(w * h)
  if (kind === 'black') return a
  if (kind === 'white') return a.fill(1)
  if (kind === 'gradient') { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = (x + y) / (w + h); return a }
  if (kind === 'noise') { for (let i = 0; i < a.length; i++) a[i] = rnd(); return a }
  for (let i = 0; i < a.length; i++) a[i] = rnd() * 0.15
  for (let n = 1 + Math.floor(rnd() * 3); n > 0; n--) {
    const cx = rnd() * w, cy = rnd() * h, rx = 1 + rnd() * w * 0.25, ry = 1 + rnd() * h * 0.25, amp = 0.5 + rnd() * 0.5
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
      if (d < 1) a[y * w + x] += amp * (1 - d * rnd() * 0.5)
    }
  }
  return a
}
/* the saliency record exactly as the analysis builds it */
function makeSal(map: Float32Array, w: number, h: number): Saliency {
  let tot = 0
  for (let j = 0; j < map.length; j++) tot += map[j]
  return { w, h, I: integral(map, w, h), tot }
}
const NO_HORIZON: Horizon = { found: false }
const FLAT_SAL = makeSal(makeMap(lcg(1), 16, 12, 'noise'), 16, 12)

function shapeError(r: Rect, ph: Size, key: CropShape): string {
  if (!(r.w > 0 && r.h > 0 && r.w <= 1 + EPS && r.h <= 1 + EPS)) return `size ${r.w} x ${r.h}`
  if (!(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1 + EPS && r.y + r.h <= 1 + EPS)) return `outside the frame: ${JSON.stringify(r)}`
  if (key === 'tight') {
    if (r.w !== r.h) return `tight is not the photo's shape: ${r.w} x ${r.h}`
    if (r.w > 0.9 + EPS || r.w < 0.5 - EPS) return `tight size ${r.w}`
  } else {
    const got = (r.w * ph.w) / (r.h * ph.h), want = RATIO[key]
    if (Math.abs(got - want) > 1e-9 * want) return `ratio ${got} instead of ${want}`
    if (Math.max(r.w, r.h) < 0.6 - EPS) return `smaller than the search ever goes: ${r.w} x ${r.h}`
  }
  return ''
}

describe('integral and rsum', () => {
  it('builds the same summed-area table as the oracle', () => {
    const rnd = lcg(0xc0ffee)
    for (const [w, h] of [[1, 1], [1, 7], [7, 1], [2, 2], [8, 8], [16, 12], [160, 120], [120, 160], [160, 90], [0, 5], [5, 0]]) {
      for (const kind of ['noise', 'blobs', 'black', 'white', 'gradient'] as MapKind[]) {
        const a = makeMap(rnd, w, h, kind)
        const mine = integral(a, w, h), ref = oracle.integral(a, w, h)
        expect(mine).toBeInstanceOf(Float64Array)
        expect(diffArrays(mine, ref), `${kind} ${w}x${h}`).toBe('')
      }
    }
    const bytes = Uint8Array.from({ length: 30 * 20 }, () => Math.floor(rnd() * 256))
    expect(diffArrays(integral(bytes, 30, 20), oracle.integral(bytes, 30, 20))).toBe('')
    const plain = Array.from({ length: 9 * 11 }, () => rnd() * 1000 - 500)
    expect(diffArrays(integral(plain, 9, 11), oracle.integral(plain, 9, 11))).toBe('')
  })

  it('leaves the first row and column at zero and ends on the total', () => {
    const I = integral([1, 2, 3, 4, 5, 6], 3, 2)
    expect(Array.from(I)).toEqual([0, 0, 0, 0, 0, 1, 3, 6, 0, 5, 12, 21])
  })

  it('rsum equals the oracle and the sum of the cells for random rectangles', () => {
    const rnd = lcg(0xbeef)
    const bad: string[] = []
    for (const [w, h] of [[1, 1], [8, 8], [37, 23], [160, 120]]) {
      const a = Uint8Array.from({ length: w * h }, () => Math.floor(rnd() * 256)), I = integral(a, w, h)
      for (let i = 0; i < 2000; i++) {
        const x0 = Math.floor(rnd() * (w + 1)), x1 = x0 + Math.floor(rnd() * (w + 1 - x0))
        const y0 = Math.floor(rnd() * (h + 1)), y1 = y0 + Math.floor(rnd() * (h + 1 - y0))
        const mine = rsum(I, w, x0, y0, x1, y1), ref = oracle.rsum(I, w, x0, y0, x1, y1)
        let brute = 0
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) brute += a[y * w + x]
        if (!Object.is(mine, ref)) bad.push(`parity ${w}x${h} ${x0},${y0},${x1},${y1}: ${mine} vs ${ref}`)
        if (mine !== brute) bad.push(`sum ${w}x${h} ${x0},${y0},${x1},${y1}: ${mine} vs ${brute}`)
      }
    }
    expect(bad.slice(0, 5)).toEqual([])
  })
})

describe('scoreCrop', () => {
  function randomRect(rnd: () => number, i: number): Rect {
    if (i % 11 === 0) return { x: 0, y: 0, w: 1, h: 1 }
    if (i % 11 === 1) { const w = 0.001 + rnd() * 0.03, h = 0.001 + rnd() * 0.03; return { x: rnd() * (1 - w), y: rnd() * (1 - h), w, h } }
    if (i % 11 === 2) return { x: rnd() * 1.2 - 0.3, y: rnd() * 1.2 - 0.3, w: 0.1 + rnd(), h: 0.1 + rnd() } // partly outside the frame
    const w = 0.05 + rnd() * 0.95, h = 0.05 + rnd() * 0.95
    return { x: rnd() * (1 - w), y: rnd() * (1 - h), w, h }
  }

  it('equals the oracle for random rectangles, subjects and horizons on every kind of map', () => {
    const rnd = lcg(0x5c04e)
    const bad: string[] = []
    let withHz = 0, withSubj = 0, total = 0
    for (const [w, h] of [[4, 4], [8, 8], [8, 11], [160, 120], [120, 160], [160, 90], [53, 31]]) {
      for (const kind of ['noise', 'blobs', 'black', 'white', 'gradient'] as MapKind[]) {
        const sal = makeSal(makeMap(rnd, w, h, kind), w, h)
        for (let i = 0; i < 600; i++) {
          const strong = rnd() < 0.6, found = rnd() < 0.5
          const an: CropInput = {
            sal,
            subject: { x: rnd(), y: rnd(), strong, box: null },
            horizon: found ? { found, deg: rnd() * 6 - 3, pos: 0.08 + rnd() * 0.84, conf: 2, span: 0.8 } : { found },
          }
          const r = randomRect(rnd, i)
          const mine = scoreCrop(an, r), ref = oracle.scoreCrop(an, r)
          const d = diffFields(mine, ref)
          const tag = `${kind} ${w}x${h} ${JSON.stringify(r)} ${JSON.stringify(an.subject)} ${JSON.stringify(an.horizon)}`
          if (d) bad.push(`parity ${d} for ${tag}`)
          for (const k of ['score', 'comp', 'keep', 'clean'] as const) if (!(mine[k] >= 0 && mine[k] <= 1)) bad.push(`${k} = ${mine[k]} for ${tag}`)
          if (mine.hz !== null && !(found && mine.hz >= 0.1 && mine.hz <= 1)) bad.push(`hz = ${mine.hz} for ${tag}`)
          if (mine.hasSubj !== strong) bad.push(`hasSubj for ${tag}`)
          if (!strong && mine.comp !== 0.5) bad.push(`comp without a subject = ${mine.comp} for ${tag}`)
          total++
          if (mine.hz !== null) withHz++
          if (strong && mine.comp > 0) withSubj++
        }
      }
    }
    expect(bad.slice(0, 5)).toEqual([])
    expect(total).toBe(21000)
    expect(withHz).toBeGreaterThan(2000)
    expect(withSubj).toBeGreaterThan(2000)
  })

  it('an empty map keeps everything and has clean edges; a subject on a thirds point scores full marks', () => {
    const black = makeSal(new Float32Array(160 * 120), 160, 120)
    const an: CropInput = { sal: black, subject: { x: 1 / 3, y: 2 / 3, strong: true, box: null }, horizon: NO_HORIZON }
    const full = scoreCrop(an, { x: 0, y: 0, w: 1, h: 1 })
    expect(full).toEqual(oracle.scoreCrop(an, { x: 0, y: 0, w: 1, h: 1 }))
    expect(full.keep).toBe(1)
    expect(full.clean).toBeCloseTo(0.7, 12)
    expect(full.comp).toBe(1)
    expect(full.hz).toBeNull()
    /* the subject too close to the edge of the rectangle is as bad as cutting it */
    expect(scoreCrop(an, { x: 0.32, y: 0, w: 0.6, h: 1 }).comp).toBe(0)
  })

  it('counts a horizon only when it lies inside the rectangle, and treats a found horizon without a position like the original', () => {
    const sal = makeSal(makeMap(lcg(7), 160, 120, 'blobs'), 160, 120)
    const an: CropInput = { sal, subject: { x: 0.5, y: 0.5, strong: false, box: null }, horizon: { found: true, deg: 0, pos: 1 / 3, conf: 2, span: 1 } }
    expect(scoreCrop(an, { x: 0, y: 0, w: 1, h: 1 }).hz).toBe(1)
    expect(scoreCrop(an, { x: 0, y: 0.4, w: 1, h: 0.6 }).hz).toBeNull()
    const noPos: CropInput = { ...an, horizon: { found: true } }
    expect(diffFields(scoreCrop(noPos, { x: 0, y: 0, w: 1, h: 1 }), oracle.scoreCrop(noPos, { x: 0, y: 0, w: 1, h: 1 }))).toBe('')
  })
})

describe('growBox', () => {
  it('equals the oracle on random maps, seeds in and out of range, strict and lenient', () => {
    const rnd = lcg(0x6b0c)
    const bad: string[] = []
    let boxes = 0, nulls = 0, flagMatters = 0
    for (let m = 0; m < 1500; m++) {
      const sw = 4 + Math.floor(rnd() * 60), sh = 4 + Math.floor(rnd() * 60)
      const kind: MapKind = (['blobs', 'blobs', 'blobs', 'noise', 'gradient', 'black', 'white'] as MapKind[])[m % 7]
      const cm = makeMap(rnd, sw, sh, kind)
      for (let i = 0; i < 6; i++) {
        const sx = Math.floor(rnd() * (sw + 8)) - 4, sy = Math.floor(rnd() * (sh + 8)) - 4
        const strict = growBox(cm, sw, sh, sx, sy, false), lenient = growBox(cm, sw, sh, sx, sy, true)
        const tag = `map ${m} (${kind} ${sw}x${sh}) seed ${sx},${sy}`
        let d = diffFields(strict, oracle.growBox(cm, sw, sh, sx, sy, false))
        if (d) bad.push(`strict ${d} for ${tag}`)
        d = diffFields(lenient, oracle.growBox(cm, sw, sh, sx, sy, true))
        if (d) bad.push(`lenient ${d} for ${tag}`)
        d = diffFields(strict, oracle.growBox(cm, sw, sh, sx, sy))
        if (d) bad.push(`default ${d} for ${tag}`)
        for (const b of [strict, lenient]) {
          if (!b) { nulls++; continue }
          boxes++
          if (!(b.x0 >= 0 && b.x0 < b.x1 && b.x1 <= 1 && b.y0 >= 0 && b.y0 < b.y1 && b.y1 <= 1)) bad.push(`not a box in 0..1: ${JSON.stringify(b)} for ${tag}`)
          if (b.x1 - b.x0 > 0.75 + EPS || b.y1 - b.y0 > 0.9 + EPS) bad.push(`too big to be a thing: ${JSON.stringify(b)} for ${tag}`)
        }
        /* strict only ever refuses more */
        if (strict && diffFields(strict, lenient)) bad.push(`lenient differs from an accepted strict box for ${tag}`)
        if (!strict && lenient) flagMatters++
      }
    }
    expect(bad.slice(0, 5)).toEqual([])
    expect(boxes).toBeGreaterThan(2000)
    expect(nulls).toBeGreaterThan(2000)
    expect(flagMatters).toBeGreaterThan(0)
  })

  it('finds the block around the seed, snapping to the strongest cell within two cells', () => {
    const sw = 20, sh = 10, cm = new Float32Array(sw * sh)
    for (let y = 3; y <= 5; y++) for (let x = 6; x <= 9; x++) cm[y * sw + x] = 1
    const want = { x0: 6 / 20, y0: 3 / 10, x1: 10 / 20, y1: 6 / 10 }
    expect(growBox(cm, sw, sh, 7, 4, false)).toEqual(want)
    expect(growBox(cm, sw, sh, 4, 1, false)).toEqual(want)
    expect(growBox(cm, sw, sh, 3, 1, false)).toBeNull()
    expect(growBox(cm, sw, sh, 7, 4, false)).toEqual(oracle.growBox(cm, sw, sh, 7, 4, false))
  })

  it('refuses an empty map, a speck, and anything that is not compact', () => {
    const sw = 20, sh = 20
    expect(growBox(new Float32Array(sw * sh), sw, sh, 10, 10, false)).toBeNull()
    expect(growBox(new Float32Array(sw * sh).fill(1), sw, sh, 10, 10, true)).toBeNull()
    const speck = new Float32Array(sw * sh)
    speck[10 * sw + 10] = speck[10 * sw + 11] = speck[11 * sw + 10] = 1
    expect(growBox(speck, sw, sh, 10, 10, true)).toBeNull()
    speck[11 * sw + 11] = 1
    expect(growBox(speck, sw, sh, 10, 10, false)).toEqual({ x0: 0.5, y0: 0.5, x1: 0.6, y1: 0.6 })
    const band = new Float32Array(sw * sh)
    for (let x = 0; x < 16; x++) band[9 * sw + x] = band[10 * sw + x] = 1 // 80% of the width
    expect(growBox(band, sw, sh, 8, 9, true)).toBeNull()
  })

  it('accepts a region covering 30 to 45 percent of the map only when lenient', () => {
    const sw = 20, sh = 20, cm = new Float32Array(sw * sh)
    for (let y = 2; y <= 12; y++) for (let x = 2; x <= 15; x++) cm[y * sw + x] = 0.6 + 0.4 * ((x * 7 + y * 3) % 5) / 4 // 154 of 400 cells
    expect(growBox(cm, sw, sh, 8, 7, false)).toBeNull()
    expect(growBox(cm, sw, sh, 8, 7, true)).toEqual({ x0: 0.1, y0: 0.1, x1: 0.8, y1: 0.65 })
    expect(oracle.growBox(cm, sw, sh, 8, 7, false)).toBeNull()
    expect(growBox(cm, sw, sh, 8, 7, true)).toEqual(oracle.growBox(cm, sw, sh, 8, 7, true))
  })
})

describe('cropFor with a subject', () => {
  function randomBox(rnd: () => number, i: number): Box {
    const span = (lo: number, hi: number): [number, number] => {
      const s = lo + rnd() * (hi - lo), a = rnd() * (1 - s)
      return [a, Math.min(1, a + s)]
    }
    let x: [number, number], y: [number, number]
    switch (i % 8) {
      case 0: x = span(0, 1); y = span(0, 1); break
      case 1: x = span(0.01, 0.15); y = span(0.01, 0.15); break
      case 2: x = span(0.02, 0.3); y = span(0.6, 1); break // tall: a standing person
      case 3: x = span(0.6, 1); y = span(0.02, 0.3); break // wide
      case 4: { // against an edge or in a corner
        x = span(0.02, 0.6); y = span(0.02, 0.6)
        const e = Math.floor(rnd() * 8)
        if (e === 0 || e === 4 || e === 6) x = [0, x[1] - x[0]]
        if (e === 1 || e === 5 || e === 7) x = [1 - (x[1] - x[0]), 1]
        if (e === 2 || e === 4 || e === 5) y = [0, y[1] - y[0]]
        if (e === 3 || e === 6 || e === 7) y = [1 - (y[1] - y[0]), 1]
        break
      }
      case 5: x = rnd() < 0.3 ? [0, 1] : span(0.8, 1); y = rnd() < 0.3 ? [0, 1] : span(0.8, 1); break // most of the picture
      case 6: { // on the grid growBox reports
        const sw = 8 + Math.floor(rnd() * 153), sh = 8 + Math.floor(rnd() * 153)
        const x0 = Math.floor(rnd() * sw), x1 = x0 + Math.floor(rnd() * (sw - x0)), y0 = Math.floor(rnd() * sh), y1 = y0 + Math.floor(rnd() * (sh - y0))
        x = [x0 / sw, (x1 + 1) / sw]; y = [y0 / sh, (y1 + 1) / sh]
        break
      }
      default: { // no extent in one or both directions
        x = span(0, 0.5); y = span(0, 0.5)
        if (rnd() < 0.6) x = [x[0], x[0]]
        if (rnd() < 0.6) y = [y[0], y[0]]
      }
    }
    return { x0: x[0], y0: y[0], x1: x[1], y1: y[1] }
  }

  it('equals the oracle for 24000 random subject boxes in every shape, stays in the frame, and never cuts a subject that fits or the top of one that does not', () => {
    const rnd = lcg(0x5ab1ec7)
    const bad: string[] = []
    const seen = { boxes: 0, fitsBoth: 0, tooTall: 0, tooWide: 0, padCut: 0 }
    for (const [name, ph] of Object.entries(PHOTOS)) {
      for (let i = 0; i < 6000; i++) {
        const B = randomBox(rnd, i), bw = B.x1 - B.x0, bh = B.y1 - B.y0
        const an: CropInput = { sal: FLAT_SAL, subject: { x: (B.x0 + B.x1) / 2, y: (B.y0 + B.y1) / 2, strong: true, box: B }, horizon: i % 5 === 0 ? { found: true, deg: 1, pos: rnd(), conf: 2, span: 0.9 } : NO_HORIZON }
        const px0 = Math.max(0, B.x0 - 0.3 * bw), px1 = Math.min(1, B.x1 + 0.3 * bw), py0 = Math.max(0, B.y0 - 0.3 * bh), py1 = Math.min(1, B.y1 + 0.08 * bh)
        seen.boxes++
        for (const key of KEYS) {
          const r = cropFor(an, ph, key), ref = oracle.cropFor(an, ph, key)
          const tag = `${name} ${key} box ${JSON.stringify(B)} -> ${JSON.stringify(r)}`
          const d = diffFields(r, ref)
          if (d) bad.push(`parity ${d} for ${tag}`)
          const s = shapeError(r, ph, key)
          if (s) bad.push(`${s} for ${tag}`)
          const fitsX = bw <= r.w, fitsY = bh <= r.h
          if (fitsX && !(r.x <= B.x0 + EPS && r.x + r.w >= B.x1 - EPS)) bad.push(`cuts the sides of a subject that fits for ${tag}`)
          if (fitsY && !(r.y <= B.y0 + EPS && r.y + r.h >= B.y1 - EPS)) bad.push(`cuts the top or bottom of a subject that fits for ${tag}`)
          /* the padded box is kept whole whenever there is room for it */
          if (px1 - px0 <= r.w && !(r.x <= px0 + EPS && r.x + r.w >= px1 - EPS)) bad.push(`cuts the side padding although it fits for ${tag}`)
          if (py1 - py0 <= r.h && !(r.y <= py0 + EPS && r.y + r.h >= py1 - EPS)) bad.push(`cuts the head room although it fits for ${tag}`)
          /* the top is never cut, whatever else has to go */
          if (!(r.y <= B.y0 + EPS)) bad.push(`cuts the top of the subject for ${tag}`)
          if (!fitsY) {
            seen.tooTall++
            if (r.y !== py0) bad.push(`a subject that is too tall does not start at its head room (${py0}) for ${tag}`)
          }
          if (!fitsX) {
            seen.tooWide++
            const mid = (B.x0 + B.x1) / 2
            if (Math.abs(r.x + r.w / 2 - mid) > 1e-9) bad.push(`a subject that is too wide is not centred for ${tag}`)
          }
          if (fitsX && fitsY) seen.fitsBoth++
          if (fitsY && py1 - py0 > r.h) seen.padCut++
        }
      }
    }
    expect(bad.slice(0, 5)).toEqual([])
    expect(seen.boxes).toBe(24000)
    expect(seen.fitsBoth).toBeGreaterThan(20000)
    expect(seen.tooTall).toBeGreaterThan(5000)
    expect(seen.tooWide).toBeGreaterThan(5000)
    expect(seen.padCut).toBeGreaterThan(500)
  })

  it('equals the oracle for random photo sizes too', () => {
    const rnd = lcg(0xa11)
    const bad: string[] = []
    for (let i = 0; i < 3000; i++) {
      const ph = { w: 200 + Math.floor(rnd() * 8000), h: 200 + Math.floor(rnd() * 8000) }
      const B = randomBox(rnd, i)
      const an: CropInput = { sal: FLAT_SAL, subject: { x: (B.x0 + B.x1) / 2, y: (B.y0 + B.y1) / 2, strong: true, box: B }, horizon: NO_HORIZON }
      for (const key of KEYS) {
        const r = cropFor(an, ph, key)
        const d = diffFields(r, oracle.cropFor(an, ph, key)) || shapeError(r, ph, key)
        if (d) bad.push(`${d} for ${ph.w}x${ph.h} ${key} ${JSON.stringify(B)}`)
        if (!(r.y <= B.y0 + EPS)) bad.push(`cuts the top for ${ph.w}x${ph.h} ${key} ${JSON.stringify(B)}`)
      }
    }
    expect(bad.slice(0, 5)).toEqual([])
  })

  it('keeps a small subject whole and where it was', () => {
    const B: Box = { x0: 0.7, y0: 0.5, x1: 0.8, y1: 0.7 }
    const an: CropInput = { sal: FLAT_SAL, subject: { x: 0.75, y: 0.6, strong: true, box: B }, horizon: NO_HORIZON }
    const sq = cropFor(an, PHOTOS.landscape, '1:1')
    expect(sq).toEqual(oracle.cropFor(an, PHOTOS.landscape, '1:1'))
    expect(sq.w).toBe(0.75)
    expect(sq.h).toBe(1)
    expect(sq.y).toBe(0)
    /* the subject sits at the same relative place in the crop as in the photo */
    expect((0.75 - sq.x) / sq.w).toBeCloseTo(0.75, 12)
    const tight = cropFor(an, PHOTOS.landscape, 'tight')
    expect(tight.w).toBe(0.5)
    expect(tight.h).toBe(0.5)
    expect((0.75 - tight.x) / tight.w).toBeCloseTo(0.75, 12)
    expect((0.6 - tight.y) / tight.h).toBeCloseTo(0.6, 12)
  })

  it('a standing person in a letterbox crop keeps the head and loses the feet', () => {
    const B: Box = { x0: 0.4, y0: 0.4, x1: 0.6, y1: 0.95 }
    const an: CropInput = { sal: FLAT_SAL, subject: { x: 0.5, y: 0.675, strong: true, box: B }, horizon: NO_HORIZON }
    const r = cropFor(an, PHOTOS.portrait, '16:9')
    expect(r).toEqual(oracle.cropFor(an, PHOTOS.portrait, '16:9'))
    expect(r.w).toBe(1)
    expect(r.h).toBeCloseTo(0.421875, 12)
    expect(r.y).toBe(Math.max(0, B.y0 - 0.3 * (B.y1 - B.y0)))
    expect(r.y).toBeLessThan(B.y0)
    expect(r.y + r.h).toBeLessThan(B.y1)
  })

  it('a subject that fits without its padding is still kept whole, head room first', () => {
    /* 0.55 tall in a 0.5625-tall crop: the box fits, box plus head room does not */
    const B: Box = { x0: 0.45, y0: 0.3, x1: 0.55, y1: 0.85 }
    const an: CropInput = { sal: FLAT_SAL, subject: { x: 0.5, y: 0.575, strong: true, box: B }, horizon: NO_HORIZON }
    const r = cropFor(an, PHOTOS.square, '16:9')
    expect(r).toEqual(oracle.cropFor(an, PHOTOS.square, '16:9'))
    expect(r.h).toBe(0.5625)
    expect(r.y).toBeLessThanOrEqual(B.y0)
    expect(r.y + r.h).toBeGreaterThanOrEqual(B.y1 - EPS)
    expect(r.y).toBeCloseTo(B.y1 - r.h, 12)
  })
})

describe('cropFor without a subject', () => {
  const SAL_SIZE: Record<string, [number, number]> = { landscape: [160, 120], portrait: [120, 160], square: [160, 160], wide: [160, 90] }

  it('equals the oracle on random saliency maps for every shape, with and without a horizon', () => {
    const rnd = lcg(0x5a11e)
    const bad: string[] = []
    let n = 0, moved = 0
    const kinds: MapKind[] = ['blobs', 'noise', 'blobs', 'gradient', 'blobs', 'black', 'white', 'blobs']
    for (const [name, ph] of Object.entries(PHOTOS)) {
      for (let m = 0; m < 24; m++) {
        const kind = kinds[m % kinds.length]
        const [w, h] = m % 6 === 5 ? [8, 8] : m % 6 === 4 ? [8 + Math.floor(rnd() * 40), 8 + Math.floor(rnd() * 40)] : SAL_SIZE[name]
        const sal = makeSal(makeMap(rnd, w, h, kind), w, h)
        const an: CropInput = {
          sal,
          /* a peak that is not a compact thing: a point without a box; a strong one only for parity */
          subject: { x: rnd(), y: rnd(), strong: m % 4 === 3, box: null },
          horizon: m % 3 === 0 ? { found: true, deg: rnd() * 4 - 2, pos: 0.1 + rnd() * 0.8, conf: 2, span: 0.9 } : NO_HORIZON,
        }
        for (const key of KEYS) {
          const r = cropFor(an, ph, key)
          const d = diffFields(r, oracle.cropFor(an, ph, key)) || shapeError(r, ph, key)
          if (d) bad.push(`${d} for ${name} ${key} map ${m} (${kind} ${w}x${h})`)
          n++
          if (r.x > 0 || r.y > 0) moved++
        }
      }
    }
    expect(bad.slice(0, 5)).toEqual([])
    expect(n).toBe(4 * 24 * 7)
    expect(moved).toBeGreaterThan(100)
  })

  /* many small maps: enough close calls between a larger and a smaller rectangle to pin the size penalty */
  it('equals the oracle on 600 small random maps', () => {
    const rnd = lcg(0x5ca1e)
    const bad: string[] = []
    const sizes = new Set<number>()
    const photos = Object.entries(PHOTOS)
    for (let m = 0; m < 600; m++) {
      const [name, ph] = photos[m % photos.length]
      const w = 8 + Math.floor(rnd() * 33), h = 8 + Math.floor(rnd() * 33)
      const sal = makeSal(makeMap(rnd, w, h, m % 3 === 0 ? 'noise' : 'blobs'), w, h)
      const an: CropInput = {
        sal,
        subject: { x: rnd(), y: rnd(), strong: m % 4 === 3, box: null },
        horizon: m % 3 === 0 ? { found: true, deg: 0, pos: 0.1 + rnd() * 0.8, conf: 2, span: 0.9 } : NO_HORIZON,
      }
      for (const key of KEYS) {
        const r = cropFor(an, ph, key)
        const d = diffFields(r, oracle.cropFor(an, ph, key)) || shapeError(r, ph, key)
        if (d) bad.push(`${d} for ${name} ${key} map ${m} (${w}x${h})`)
        sizes.add(Math.round(Math.max(r.w, r.h) * 100))
      }
    }
    expect(bad.slice(0, 5)).toEqual([])
    /* every step of both size ladders gets chosen somewhere */
    expect([...sizes].sort((a, b) => a - b)).toEqual([60, 66, 68, 74, 76, 82, 84, 90, 92, 100])
  })

  it('moves toward the content', () => {
    const w = 160, h = 120, map = new Float32Array(w * h)
    for (let y = 70; y < 110; y++) for (let x = 110; x < 150; x++) map[y * w + x] = 1
    const an: CropInput = { sal: makeSal(map, w, h), subject: { x: 0.8, y: 0.75, strong: false, box: null }, horizon: NO_HORIZON }
    const r = cropFor(an, PHOTOS.landscape, '1:1')
    expect(r).toEqual(oracle.cropFor(an, PHOTOS.landscape, '1:1'))
    expect(r.x).toBeGreaterThan(0)
    expect(r.x).toBeLessThanOrEqual(110 / w)
    expect(r.x + r.w).toBeGreaterThanOrEqual(150 / w)
    expect(r.y).toBeLessThanOrEqual(70 / h)
    expect(r.y + r.h).toBeGreaterThanOrEqual(110 / h)
  })

  it('on a blank map takes the largest rectangle of each shape from the top left', () => {
    for (const fill of [0, 1]) {
      const an: CropInput = { sal: makeSal(new Float32Array(160 * 120).fill(fill), 160, 120), subject: { x: 0.5, y: 0.5, strong: false, box: null }, horizon: NO_HORIZON }
      for (const key of KEYS) {
        const r = cropFor(an, PHOTOS.landscape, key)
        expect(diffFields(r, oracle.cropFor(an, PHOTOS.landscape, key)), `${key} ${fill}`).toBe('')
        expect(shapeError(r, PHOTOS.landscape, key), `${key} ${fill}`).toBe('')
      }
      expect(cropFor(an, PHOTOS.landscape, 'tight').w).toBe(0.9)
      expect(Math.max(cropFor(an, PHOTOS.landscape, '4:5').h, cropFor(an, PHOTOS.landscape, '16:9').w)).toBe(1)
    }
  })
})

describe('suggestCrops', () => {
  it('offers the five shapes in the original order, each equal to cropFor and to the oracle', () => {
    const rnd = lcg(0x5066e57)
    for (const [name, ph] of Object.entries(PHOTOS)) {
      for (let m = 0; m < 6; m++) {
        const sal = makeSal(makeMap(rnd, 80, 60, m % 2 ? 'blobs' : 'noise'), 80, 60)
        const box: Box | null = m < 3 ? { x0: 0.2 + rnd() * 0.2, y0: 0.1 + rnd() * 0.2, x1: 0.5 + rnd() * 0.4, y1: 0.5 + rnd() * 0.5 } : null
        const an: CropInput = { sal, subject: { x: rnd(), y: rnd(), strong: box !== null, box }, horizon: m === 1 || m === 4 ? { found: true, deg: 0.5, pos: 0.4, conf: 2, span: 0.9 } : NO_HORIZON }
        const mine = suggestCrops(an, ph), ref = oracle.suggestCrops(an, ph)
        expect(mine, `${name} ${m}`).toEqual(ref)
        expect(mine.map((c) => c.key)).toEqual(['tight', '4:5', '1:1', '16:9', '9:16'])
        expect(mine.map((c) => c.aspect)).toEqual(['orig', '4:5', '1:1', '16:9', '9:16'])
        for (const c of mine) expect(diffFields(c.rect, cropFor(an, ph, c.key))).toBe('')
      }
    }
  })
})
