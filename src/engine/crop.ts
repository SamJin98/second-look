import { RATIOS } from './params'
import type { Box, CropInput, CropKey, CropScore, CropShape, CropSuggestion, PhotoState, Rect } from './types'
import { clamp } from './util'

export function integral(a: ArrayLike<number>, W: number, H: number): Float64Array {
  const I = new Float64Array((W + 1) * (H + 1))
  for (let y = 0; y < H; y++) {
    let row = 0
    for (let x = 0; x < W; x++) {
      row += a[y * W + x]
      I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row
    }
  }
  return I
}

export const rsum = (I: ArrayLike<number>, W: number, x0: number, y0: number, x1: number, y1: number): number =>
  I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0]

export function scoreCrop(an: CropInput, r: Rect): CropScore {
  const s = an.sal, W = s.w, H = s.h
  const x0 = clamp(Math.round(r.x * W), 0, W - 4), y0 = clamp(Math.round(r.y * H), 0, H - 4)
  const x1 = clamp(Math.round((r.x + r.w) * W), x0 + 4, W), y1 = clamp(Math.round((r.y + r.h) * H), y0 + 4, H)
  const m = rsum(s.I, W, x0, y0, x1, y1)
  const keep = s.tot > 0 ? clamp(m / s.tot, 0, 1) : 1
  let comp = 0.5
  const hasSubj = an.subject.strong
  if (hasSubj) {
    const sx = (an.subject.x - r.x) / r.w, sy = (an.subject.y - r.y) / r.h
    if (sx < 0.04 || sx > 0.96 || sy < 0.04 || sy > 0.96) comp = 0
    else {
      let dp = 9, dl = 9
      for (const p of [1 / 3, 2 / 3]) {
        dl = Math.min(dl, Math.abs(sx - p), Math.abs(sy - p))
        for (const q of [1 / 3, 2 / 3]) dp = Math.min(dp, Math.hypot(sx - p, sy - q))
      }
      comp = Math.max(Math.exp(-((dp / 0.11) ** 2)), 0.62 * Math.exp(-((dl / 0.05) ** 2)), 0.6 * Math.exp(-((Math.hypot(sx - 0.5, sy - 0.5) / 0.07) ** 2)), 0.12)
    }
  }
  const bx = Math.max(1, Math.round((x1 - x0) * 0.06)), by = Math.max(1, Math.round((y1 - y0) * 0.06))
  const inner = rsum(s.I, W, x0 + bx, y0 + by, x1 - bx, y1 - by)
  const aAll = (x1 - x0) * (y1 - y0), aIn = (x1 - x0 - 2 * bx) * (y1 - y0 - 2 * by)
  const dens = m > 0 && aAll > aIn ? ((m - inner) / (aAll - aIn)) / (m / aAll) : 1
  const clean = clamp(1.45 - dens * 0.75, 0, 1)
  let hz: number | null = null
  if (an.horizon.found) {
    const hy = ((an.horizon.pos as number) - r.y) / r.h
    if (hy > 0.03 && hy < 0.97) hz = Math.max(Math.exp(-((Math.min(Math.abs(hy - 1 / 3), Math.abs(hy - 2 / 3)) / 0.07) ** 2)), 0.1)
  }
  const score = hz === null ? 0.55 * comp + 0.27 * keep + 0.18 * clean : 0.42 * comp + 0.22 * keep + 0.14 * clean + 0.22 * hz
  return { score, comp, keep, clean, hz, hasSubj }
}

/* Connected region of strong local contrast around a seed cell, as a box in 0..1. Null when it is not a compact thing. */
export function growBox(cm: ArrayLike<number>, sw: number, sh: number, sx: number, sy: number, lenient: boolean): Box | null {
  let bi = -1, bv = 0
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const x = clamp(sx + dx, 0, sw - 1), y = clamp(sy + dy, 0, sh - 1), j = y * sw + x
    if (cm[j] > bv) { bv = cm[j]; bi = j }
  }
  if (bi < 0 || !(bv > 0)) return null
  const thr = bv * 0.45, seen = new Uint8Array(sw * sh), stack = [bi]
  seen[bi] = 1
  let x0 = sw, y0 = sh, x1 = 0, y1 = 0, cnt = 0
  while (stack.length) {
    const j = stack.pop() as number, x = j % sw, y = (j / sw) | 0
    cnt++
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
    if (x > 0 && !seen[j - 1] && cm[j - 1] >= thr) { seen[j - 1] = 1; stack.push(j - 1) }
    if (x < sw - 1 && !seen[j + 1] && cm[j + 1] >= thr) { seen[j + 1] = 1; stack.push(j + 1) }
    if (y > 0 && !seen[j - sw] && cm[j - sw] >= thr) { seen[j - sw] = 1; stack.push(j - sw) }
    if (y < sh - 1 && !seen[j + sw] && cm[j + sw] >= thr) { seen[j + sw] = 1; stack.push(j + sw) }
  }
  const bw = (x1 - x0 + 1) / sw, bh = (y1 - y0 + 1) / sh
  if (cnt < 4 || cnt / (sw * sh) > (lenient ? 0.45 : 0.3) || bw > 0.75 || bh > 0.9) return null
  return { x0: x0 / sw, y0: y0 / sh, x1: (x1 + 1) / sw, y1: (y1 + 1) / sh }
}

/* One suggested rectangle for a shape ("tight" = the photo's own shape, smaller than the full frame).
   With a subject: never cut it, and keep it where the photographer put it. Which way a person faces
   cannot be told by rules, so the subject is never pushed to one side.
   Without one: search for the rectangle that scores best on content, edges and horizon placement. */
export function cropFor(an: CropInput, ph: Pick<PhotoState, 'w' | 'h'>, key: CropShape): Rect {
  const tight = key === 'tight', r0 = tight ? 0 : (RATIOS[key] as number), rN = r0 === 0 ? 1 : r0 * ph.h / ph.w
  const mw = rN >= 1 ? 1 : rN, mh = rN >= 1 ? 1 / rN : 1, B = an.subject.box
  if (B) {
    const bw = B.x1 - B.x0, bh = B.y1 - B.y0, cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2
    /* what must stay inside: generous above (heads), modest at the sides, a little below */
    const px0 = Math.max(0, B.x0 - 0.3 * bw), px1 = Math.min(1, B.x1 + 0.3 * bw), py0 = Math.max(0, B.y0 - 0.3 * bh), py1 = Math.min(1, B.y1 + 0.08 * bh)
    const fit = (pos: number, size: number, lo: number, hi: number, b0: number, b1: number, keepStart: boolean): number => {
      if (hi - lo <= size) {
        if (pos > lo) pos = lo
        if (pos + size < hi) pos = hi - size
      }
      else if (b1 - b0 <= size) pos = clamp(keepStart ? lo : (lo + hi) / 2 - size / 2, b1 - size, b0) // the padding does not fit but the subject does
      else pos = keepStart ? lo : (b0 + b1) / 2 - size / 2 // the subject itself does not fit: keep its top
      return clamp(pos, 0, 1 - size)
    }
    const s = tight ? clamp(Math.max(bh / 0.6, bw / 0.5, px1 - px0, py1 - py0), 0.5, 0.9) : 1, w = mw * s, h = mh * s
    return { x: fit(cx - cx * w, w, px0, px1, B.x0, B.x1, false), y: fit(cy - cy * h, h, py0, py1, B.y0, B.y1, true), w, h }
  }
  let best: { v: number; rect: Rect } | null = null
  for (const sc of tight ? [0.9, 0.82, 0.74, 0.66, 0.6] : [1, 0.92, 0.84, 0.76, 0.68, 0.6]) {
    const w = mw * sc, h = mh * sc, nx = w < 0.999 ? 20 : 0, ny = h < 0.999 ? 20 : 0
    for (let iy = 0; iy <= ny; iy++) for (let ix = 0; ix <= nx; ix++) {
      const r: Rect = { x: nx ? (1 - w) * ix / nx : 0, y: ny ? (1 - h) * iy / ny : 0, w, h }
      const v = scoreCrop(an, r).score * Math.pow(sc, 0.35)
      if (!best || v > best.v) best = { v, rect: r }
    }
  }
  return (best as { v: number; rect: Rect }).rect
}

const SUGGESTED: CropKey[] = ['tight', '4:5', '1:1', '16:9', '9:16']

export const suggestCrops = (an: CropInput, ph: Pick<PhotoState, 'w' | 'h'>): CropSuggestion[] =>
  SUGGESTED.map((key) => ({ key, aspect: key === 'tight' ? 'orig' : key, rect: cropFor(an, ph, key) }))
