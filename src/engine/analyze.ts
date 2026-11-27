import { LIN, boxBlur } from './color'
import { growBox, integral, suggestCrops } from './crop'
import type { Analysis, Box, Horizon, Hues, Percentiles, PhotoState, Subject, Swatch } from './types'
import { clamp } from './util'

/* ================= analysis (fixed rules only) ================= */
export function percentile(hist: ArrayLike<number>, total: number, q: number): number {
  let s = 0
  const t = total * q
  for (let i = 0; i < 256; i++) {
    s += hist[i]
    if (s >= t) return i
  }
  return 255
}

export function detectHorizon(lum: Float32Array, W: number, H: number): Horizon {
  const gyA = new Float32Array(W * H), gh = new Uint32Array(256)
  let cnt = 0
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x
    const gy = lum[i + W - 1] + 2 * lum[i + W] + lum[i + W + 1] - lum[i - W - 1] - 2 * lum[i - W] - lum[i - W + 1]
    const gx = lum[i - W + 1] + 2 * lum[i + 1] + lum[i + W + 1] - lum[i - W - 1] - 2 * lum[i - 1] - lum[i + W - 1]
    const a = Math.abs(gy)
    if (a > 1.6 * Math.abs(gx) && a > 12) { gyA[i] = a; gh[Math.min(255, a >> 2)]++; cnt++ }
  }
  if (cnt < W) return { found: false }
  const keep = Math.min(cnt, W * H * 0.07)
  let thr = 255, acc = 0
  for (; thr > 0; thr--) { acc += gh[thr]; if (acc >= keep) break }
  const xs: number[] = [], ys: number[] = [], ws: number[] = []
  let wsum = 0
  const cx = (W - 1) / 2, cy = (H - 1) / 2
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const a = gyA[y * W + x]
    if (a >= thr * 4) { const wv = Math.min(a, 240); xs.push(x - cx); ys.push(y - cy); ws.push(wv); wsum += wv }
  }
  const n = xs.length
  if (n < W * 0.5) return { found: false }
  const off = H + W, bins = new Float32Array(2 * off + 2)
  const scores: number[] = []
  let best = -1, bestI = 0, bestRho = 0
  for (let ai = 0, deg = -12; deg <= 12.001; deg += 0.25, ai++) {
    const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t)
    bins.fill(0)
    for (let j = 0; j < n; j++) { const b = Math.round(ys[j] * c - xs[j] * s) + off; if (b > 0 && b < bins.length - 1) bins[b] += ws[j] }
    let pk = 0, pb = 0
    for (let b = 1; b < bins.length - 1; b++) { const v = bins[b - 1] + bins[b] + bins[b + 1]; if (v > pk) { pk = v; pb = b } }
    scores.push(pk)
    if (pk > best) { best = pk; bestI = ai; bestRho = pb - off }
  }
  let deg = -12 + bestI * 0.25
  if (bestI > 0 && bestI < scores.length - 1) {
    const a = scores[bestI - 1], b = scores[bestI], c = scores[bestI + 1], den = a - 2 * b + c
    if (den < 0) deg += 0.25 * clamp(0.5 * (a - c) / den, -0.5, 0.5)
  }
  const conf = best / ((wsum / n) * W)
  const sorted = scores.slice().sort((a, b) => a - b), med = sorted[sorted.length >> 1]
  const pos = (cy + bestRho / Math.cos(deg * Math.PI / 180)) / (H - 1)
  /* an edge at the very limit of the search range is not a horizon we can trust */
  const tb = (-12 + bestI * 0.25) * Math.PI / 180, cB = Math.cos(tb), sB = Math.sin(tb), cols = new Uint8Array(W)
  let span = 0
  for (let j = 0; j < n; j++) if (Math.abs(ys[j] * cB - xs[j] * sB - bestRho) <= 2) { const x = Math.round(xs[j] + cx); if (!cols[x]) { cols[x] = 1; span++ } }
  return { found: conf > 1.1 && best > med * 1.25 && pos > 0.08 && pos < 0.92 && Math.abs(deg) < 11.5 && span >= W * 0.55, deg, pos, conf, span: span / W }
}

/** The original analyze() after the canvas read: d is the RGBA of the frame already drawn at analysis size W x H. */
export function analyzePixels(d: Uint8ClampedArray, W: number, H: number, ph: Pick<PhotoState, 'w' | 'h' | 'subj'>): Analysis {
  const n = W * H
  const lum = new Float32Array(n), hist = new Float64Array(256), histMx = new Float64Array(256)
  let clipHi = 0, satSum = 0, satN = 0, chroN = 0, fAqua = 0, fGreen = 0, fWarm = 0, chroTot = 0, nN = 0, nR = 0, nG = 0, nB = 0
  const hw = new Float64Array(36), hc = new Float64Array(36), hr = new Float64Array(36), hg = new Float64Array(36), hb = new Float64Array(36)
  for (let i = 0, j = 0; j < n; i += 4, j++) {
    const r = d[i], g = d[i + 1], b = d[i + 2], Y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    lum[j] = Y; hist[Math.min(255, Y | 0)]++
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), ch = mx - mn
    if (mn >= 250) clipHi++
    histMx[mx]++
    if (Y > 25 && Y < 242) { satSum += mx ? ch / mx : 0; satN++ }
    if (ch > 26) {
      let hh = mx === r ? (g - b) / ch : mx === g ? (b - r) / ch + 2 : (r - g) / ch + 4
      hh *= 60
      if (hh < 0) hh += 360
      chroN++; chroTot += ch
      const bi = Math.min(35, (hh / 10) | 0)
      hw[bi] += ch; hc[bi]++; hr[bi] += r; hg[bi] += g; hb[bi] += b
      if (hh >= 160 && hh < 262) fAqua += ch
      else if (hh >= 65 && hh < 160) fGreen += ch
      else if (hh < 62 || hh >= 335) fWarm += ch
    } else { nN++; nR += r; nG += g; nB += b }
  }
  const p: Percentiles = {
    pMx: percentile(histMx, n, 0.995),
    p005: percentile(hist, n, 0.005),
    p10: percentile(hist, n, 0.1),
    p50: percentile(hist, n, 0.5),
    p90: percentile(hist, n, 0.9),
    p95: percentile(hist, n, 0.95),
    p995: percentile(hist, n, 0.995),
  }
  /* white point: average of the brightest, not-too-colorful, unclipped pixels */
  const NB = 14, wq = new Float64Array(NB * 4), yT = Math.max(p.p95, 100)
  let wn = 0
  for (let i = 0, j = 0; j < n; i += 4, j++) {
    if (lum[j] < yT) continue
    const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), st = (mx - mn) / mx
    if (mx >= 250 || st > 0.14) continue // pale sky and sand are not white
    const k = Math.min(NB - 1, (st * 100) | 0) * 4
    wq[k]++; wq[k + 1] += LIN[r]; wq[k + 2] += LIN[g]; wq[k + 3] += LIN[b]; wn++
  }
  let wr = 0, wg = 0, wb = 0, wc = 0 // a real cast tints even the most neutral of them
  for (let k = 0; k < NB * 4 && wc < wn * 0.25; k += 4) { wc += wq[k]; wr += wq[k + 1]; wg += wq[k + 2]; wb += wq[k + 3] }
  const hues: Hues = chroTot ? { aqua: fAqua / chroTot, green: fGreen / chroTot, warm: fWarm / chroTot, chroma: chroN / n } : { aqua: 0, green: 0, warm: 0, chroma: 0 }
  let wbEst: Analysis['wbEst'] = null
  if (wn > n * 0.008 && wr > 0 && wg > 0 && wb > 0) wbEst = { t: Math.log(wb / wr) / 0.7 * 100, n: Math.log(wg / Math.sqrt(wr * wb)) / 0.25 * 100 }

  /* palette: the strongest hue clusters plus the neutral remainder */
  const pal: Swatch[] = [], used = new Uint8Array(36)
  for (let it = 0; it < 4; it++) {
    let bi = -1, bv = 0
    for (let k = 0; k < 36; k++) if (!used[k] && hw[k] > bv) { bv = hw[k]; bi = k }
    if (bi < 0) break
    let cN = 0, r = 0, g = 0, b = 0
    for (let o = -2; o <= 2; o++) {
      const k = (bi + o + 36) % 36
      if (used[k]) continue
      used[k] = 1; cN += hc[k]; r += hr[k]; g += hg[k]; b += hb[k]
    }
    if (cN / n > 0.025) pal.push({ share: cN / n, rgb: [r / cN, g / cN, b / cN] })
  }
  if (nN / n > 0.04) pal.push({ share: nN / n, rgb: [nR / nN, nG / nN, nB / nN] })
  pal.sort((a, b) => b.share - a.share)

  const horizon = detectHorizon(lum, W, H)

  /* saliency at half resolution: distance from the average color + edge strength */
  const sw = W >> 1, sh = H >> 1, m = sw * sh, cl = new Float32Array(m), ca = new Float32Array(m), cb = new Float32Array(m)
  let mL = 0, mA = 0, mB = 0
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    let r = 0, g = 0, b = 0
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const i = ((y * 2 + dy) * W + x * 2 + dx) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2] }
    const j = y * sw + x
    cl[j] = (r + g + b) / 12; ca[j] = (r - g) / 4; cb[j] = ((r + g) / 2 - b) / 4
    mL += cl[j]; mA += ca[j]; mB += cb[j]
  }
  mL /= m; mA /= m; mB /= m
  const sc1 = new Float32Array(m), se = new Float32Array(m)
  let a1 = 0, a2 = 0
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const j = y * sw + x
    sc1[j] = Math.sqrt(0.25 * (cl[j] - mL) ** 2 + (ca[j] - mA) ** 2 + (cb[j] - mB) ** 2); a1 += sc1[j]
    if (x > 0 && y > 0 && x < sw - 1 && y < sh - 1) { se[j] = Math.abs(cl[j + 1] - cl[j - 1]) + Math.abs(cl[j + sw] - cl[j - sw]); a2 += se[j] }
  }
  a1 = a1 / m || 1; a2 = a2 / m || 1
  let sal: Float32Array = new Float32Array(m)
  for (let j = 0; j < m; j++) sal[j] = 0.6 * Math.min(sc1[j] / (a1 * 3), 1) + 0.4 * Math.min(se[j] / (a2 * 4), 1)
  sal = boxBlur(sal, sw, sh, 2)
  /* the subject: where a patch differs most from its own surroundings (so even texture, like a field, does not count) */
  const rS = Math.max(1, Math.round(Math.max(sw, sh) * 0.015)), rL = Math.max(4, Math.round(Math.max(sw, sh) * 0.13))
  const sL = boxBlur(cl, sw, sh, rS), sA = boxBlur(ca, sw, sh, rS), sB = boxBlur(cb, sw, sh, rS)
  const lL = boxBlur(cl, sw, sh, rL), lA = boxBlur(ca, sw, sh, rL), lB = boxBlur(cb, sw, sh, rL)
  const cs = new Float32Array(m)
  let csAvg = 0
  for (let j = 0; j < m; j++) { cs[j] = Math.sqrt(0.5 * (sL[j] - lL[j]) ** 2 + (sA[j] - lA[j]) ** 2 + (sB[j] - lB[j]) ** 2); csAvg += cs[j] }
  csAvg = csAvg / m || 1
  const br = Math.max(2, Math.round(Math.max(sw, sh) * 0.04)), blob = boxBlur(cs, sw, sh, br)
  let pk = 0, pj = 0
  for (let j = 0; j < m; j++) if (blob[j] > pk) { pk = blob[j]; pj = j }
  const strong = pk > csAvg * 2 && pk > 6 // the floor keeps border bias on a smooth gradient from counting
  const auto = strong ? growBox(cs, sw, sh, pj % sw, (pj / sw) | 0, false) : null
  let subject: Subject
  if (ph.subj) {
    const t = ph.subj, sx = clamp(Math.floor(t.x * sw), 0, sw - 1), sy = clamp(Math.floor(t.y * sh), 0, sh - 1)
    const inAuto = auto && t.x >= auto.x0 && t.x <= auto.x1 && t.y >= auto.y0 && t.y <= auto.y1
    const box: Box = (inAuto ? auto : growBox(cs, sw, sh, sx, sy, true)) || { x0: Math.max(0, t.x - 0.07), x1: Math.min(1, t.x + 0.07), y0: Math.max(0, t.y - 0.1), y1: Math.min(1, t.y + 0.1) }
    subject = { x: t.x, y: t.y, strong: true, box }
  } else subject = auto ? { x: (auto.x0 + auto.x1) / 2, y: (auto.y0 + auto.y1) / 2, strong: true, box: auto } : { x: ((pj % sw) + 0.5) / sw, y: (((pj / sw) | 0) + 0.5) / sh, strong: false, box: null } // a peak that is not a compact thing is not a subject
  let tot = 0
  for (let j = 0; j < m; j++) tot += sal[j]

  const an: Analysis = { hist, n, p, clipHi: clipHi / n, sat: satN ? satSum / satN : 0, hues, wbEst, pal, horizon, subject, sal: { w: sw, h: sh, I: integral(sal, sw, sh), tot }, crops: [] }
  an.crops = suggestCrops(an, ph)
  return an
}
