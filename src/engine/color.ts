import type { BlurMap, LUTs, Params, RenderParams } from './types'
import { clamp } from './util'

type RGB = [number, number, number]

export const LIN = new Float32Array(256)
for (let i = 0; i < 256; i++) { const x = i / 255; LIN[i] = x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4) }

export const toSrgb = (x: number): number => (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055)

export function wbGains(P: Pick<Params, 'temp' | 'tint'>): RGB {
  const t = P.temp / 100, n = P.tint / 100
  const r = Math.exp(0.35 * t), b = Math.exp(-0.35 * t), g = Math.exp(-0.25 * n)
  const m = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return [r / m, g / m, b / m]
}

export function toneCurve(i: number, P: Params, gain: number): number {
  const ev = Math.pow(2, P.exposure / 50), g = gain * Math.max(ev, 1)
  let l0 = LIN[i]
  if (ev < 1) l0 = Math.min(1, ev * l0 / (1 - (1 - ev) * l0)) // darkening pulls the midtones down but leaves white white (rounding can land a hair above 1, and pow of a negative is NaN)
  const l = g >= 1 ? 1 - Math.pow(1 - l0, g) : l0 * g // brightening keeps a soft shoulder
  let x = toSrgb(l)
  const bp = -clamp(P.blacks, -100, 100) / 100 * 0.12, wp = 1 - clamp(P.whites, -100, 100) / 100 * 0.22
  x = clamp((x - bp) / (wp - bp), 0, 1)
  const sh = clamp(P.shadows, -100, 100) / 100, hi = clamp(P.highlights, -100, 100) / 100
  x = clamp(x + sh * (sh < 0 ? 1 : 1.4) * x * Math.pow(1 - x, 3) + hi * (hi > 0 ? 1 : 1.4) * (1 - x) * x * x * x, 0, 1)
  const p = Math.pow(2, clamp(P.contrast, -100, 100) / 100 * 0.9)
  x = x < 0.5 ? 0.5 * Math.pow(2 * x, p) : 1 - 0.5 * Math.pow(2 * (1 - x), p)
  const f = clamp(P.fade, 0, 100) / 100
  return x * (1 - 0.16 * f) + 0.11 * f
}

export function buildLUTs(P: Params): LUTs {
  const [gr, gg, gb] = wbGains(P)
  const r = new Float32Array(256), g = new Float32Array(256), b = new Float32Array(256)
  for (let i = 0; i < 256; i++) { r[i] = toneCurve(i, P, gr) * 255; g[i] = toneCurve(i, P, gg) * 255; b[i] = toneCurve(i, P, gb) * 255 }
  return { r, g, b }
}

export function hueRgb(h: number): RGB {
  const f = (n: number) => { const k = (n + h / 60) % 6; return 1 - Math.max(0, Math.min(k, 4 - k, 1)) }
  return [f(5), f(3), f(1)]
}

export function tintSum(list: readonly (readonly [number, number])[]): RGB {
  const o: RGB = [0, 0, 0]
  for (const [h, amt] of list) {
    const a = clamp(amt, 0, 100); if (!a) continue
    const c = hueRgb(((h % 360) + 360) % 360), y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], k = a / 100 * 70
    o[0] += (c[0] - y) * k; o[1] += (c[1] - y) * k; o[2] += (c[2] - y) * k
  }
  return o
}

export const band = (h: number, a: number, b: number, c: number, d: number): number =>
  h <= a || h >= d ? 0 : h < b ? (h - a) / (b - a) : h <= c ? 1 : (d - h) / (d - c)

/* src/dst: RGBA rows y0..y0+h of an image that is w × H overall. Safe in place. */
export function process(
  src: Uint8ClampedArray | Uint8Array, dst: Uint8ClampedArray, w: number, h: number, y0: number, H: number,
  P: RenderParams, L: LUTs, blur?: BlurMap | null,
): void {
  const lr = L.r, lg = L.g, lb = L.b
  const sat = Math.max(0, 1 + P.saturation / 100), vib = P.vibrance / 100
  const aS = P.aquaSat / 100, aH = P.aquaHue / 100, aL = P.aquaLum / 100, gS = P.greenSat / 100, wS = P.warmSat / 100
  const useSel = aS || aH || aL || gS || wS
  const cl = blur ? P.clarity / 100 * 0.9 : 0
  const bm = blur && cl ? blur : null
  const vg = clamp(P.vignette, 0, 100) / 100 * 0.7
  const ts = tintSum(P.shT || []), th = tintSum(P.hiT || [])
  const split = ts[0] || ts[1] || ts[2] || th[0] || th[1] || th[2]
  const bx0 = new Int32Array(bm ? w : 0), btx = new Float32Array(bm ? w : 0)
  if (bm) {
    for (let x = 0; x < w; x++) { const fx = clamp((x + 0.5) / w * bm.w - 0.5, 0, bm.w - 1.001); bx0[x] = fx | 0; btx[x] = fx - (fx | 0) }
  }
  for (let y = 0; y < h; y++) {
    const gy = (y0 + y + 0.5) / H, dy = (gy - 0.5) * 2
    let by0 = 0, bty = 0, brow0 = 0, brow1 = 0
    if (bm) { const fy = clamp(gy * bm.h - 0.5, 0, bm.h - 1.001); by0 = fy | 0; bty = fy - by0; brow0 = by0 * bm.w; brow1 = brow0 + bm.w }
    let i = y * w * 4
    for (let x = 0; x < w; x++, i += 4) {
      const sr = src[i], sg = src[i + 1], sb = src[i + 2]
      let r = lr[sr], g = lg[sg], b = lb[sb]
      let Y = 0.2126 * r + 0.7152 * g + 0.0722 * b
      if (bm) {
        const bd = bm.d, x0 = bx0[x], tx = btx[x]
        const bl = (bd[brow0 + x0] * (1 - tx) + bd[brow0 + x0 + 1] * tx) * (1 - bty) + (bd[brow1 + x0] * (1 - tx) + bd[brow1 + x0 + 1] * tx) * bty
        const yn = clamp(Y / 127.5 - 1, -1, 1), add = cl * (0.2126 * sr + 0.7152 * sg + 0.0722 * sb - bl) * (1 - yn * yn)
        r += add; g += add; b += add; Y += add
      }
      const mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b), c = mx - mn
      let k = sat
      if (vib) k *= Math.max(0, 1 + vib * (1 - (mx > 1 ? c / mx : 0)))
      if (useSel && c > 6) {
        let hh = mx === r ? (g - b) / c : mx === g ? (b - r) / c + 2 : (r - g) / c + 4
        hh *= 60; if (hh < 0) hh += 360
        const cw = c >= 40 ? 1 : (c - 6) / 34 // ramps up from zero, so pale skies get no hard edge
        const wa = band(hh, 150, 178, 245, 272) * cw
        const wg = band(hh, 58, 80, 140, 165) * cw
        const ww = (hh > 180 ? band(hh, 340, 358, 361, 362) : band(hh, -1, 0, 50, 72)) * cw
        k *= Math.max(0, 1 + aS * wa + gS * wg + wS * ww)
        if (wa > 0) {
          if (aH) g += aH * wa * c * 0.45
          if (aL) { const m = Math.max(0, 1 + aL * 0.5 * wa); r *= m; g *= m; b *= m }
          Y = 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
      }
      if (k !== 1) { r = Y + (r - Y) * k; g = Y + (g - Y) * k; b = Y + (b - Y) * k }
      if (split) {
        const yn = clamp(Y / 255, 0, 1), a = (1 - yn) * (1 - yn), bb = yn * yn
        r += ts[0] * a + th[0] * bb; g += ts[1] * a + th[1] * bb; b += ts[2] * a + th[2] * bb
      }
      if (vg) { const dx = ((x + 0.5) / w - 0.5) * 2, d2 = (dx * dx + dy * dy) / 2, m = 1 - vg * d2 * d2; r *= m; g *= m; b *= m }
      dst[i] = r; dst[i + 1] = g; dst[i + 2] = b; dst[i + 3] = 255
    }
  }
}

export function boxBlur(a: Float32Array, W: number, H: number, r: number): Float32Array {
  const t = new Float32Array(a.length), o = new Float32Array(a.length), n = 2 * r + 1
  for (let y = 0; y < H; y++) {
    const row = y * W; let s = 0
    for (let x = -r; x <= r; x++) s += a[row + clamp(x, 0, W - 1)]
    for (let x = 0; x < W; x++) { t[row + x] = s / n; s += a[row + Math.min(W - 1, x + r + 1)] - a[row + Math.max(0, x - r)] }
  }
  for (let x = 0; x < W; x++) {
    let s = 0
    for (let y = -r; y <= r; y++) s += t[clamp(y, 0, H - 1) * W + x]
    for (let y = 0; y < H; y++) { o[y * W + x] = s / n; s += t[Math.min(H - 1, y + r + 1) * W + x] - t[Math.max(0, y - r) * W + x] }
  }
  return o
}

/* low-res blurred luma used by clarity; the same map serves preview and full-size export */
export function blurLuma(l: Float32Array, w: number, h: number): BlurMap {
  return { w, h, d: boxBlur(boxBlur(l, w, h, 6), w, h, 6) }
}
