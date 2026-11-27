import { toneCurve } from './color'
import { DEF, FULL, LOOKS, LOOK_AMT, isSplit } from './params'
import type { Analysis, Base, Fix, FixId, Layers, LookId, LookReason, ParamKey, Params, PhotoState, RenderParams, Tone, ToneState } from './types'
import { clamp } from './util'

export const anKeyOf = (ph: PhotoState): string =>
  ph.id + '|' + ph.angle + '|' + (ph.subj ? ph.subj.x.toFixed(3) + ',' + ph.subj.y.toFixed(3) : '')

export const fixOn = (ph: PhotoState, f: Fix): boolean => (f.id === 'level' ? ph.angle === f.angle : !!ph.fix[f.id])

/* what the switched-on fixes and the chosen style add to each slider, plus the style's own tints */
export function layers(ph: PhotoState, lookId?: LookId | null, amt?: number | null): Layers {
  const add = {} as Params
  for (const k in DEF) add[k as ParamKey] = 0
  if (ph.base) for (const f of ph.base.fixes) if (f.p && ph.fix[f.id]) for (const k in f.p) add[k as ParamKey] += f.p[k as ParamKey] as number
  const L = LOOKS.find((l) => l.id === (lookId ?? ph.look)), s = (amt ?? ph.lookAmt) / 100
  const shT: [number, number][] = [], hiT: [number, number][] = []
  if (L && s > 0) {
    for (const k in L.p) if (!isSplit(k)) add[k as ParamKey] += (L.p[k as ParamKey] as number) * s
    if (L.p.saturation !== undefined && L.p.saturation <= -100) add.saturation = -100 // a black-and-white style is black and white at any strength
    if (L.p.shAmt) shT.push([L.p.shHue as number, L.p.shAmt * s])
    if (L.p.hiAmt) hiT.push([L.p.hiHue as number, L.p.hiAmt * s])
  }
  return { add, shT, hiT }
}

export function finalParams(ph: PhotoState, lookId?: LookId | null, amt?: number | null): RenderParams {
  const { add, shT, hiT } = layers(ph, lookId, amt), P = { ...ph.adjust } as RenderParams
  for (const k in add) if (!isSplit(k)) P[k as ParamKey] += add[k as ParamKey]
  P.shT = [[P.shHue, P.shAmt], ...shT]
  P.hiT = [[P.hiHue, P.hiAmt], ...hiT]
  return P
}

/* st says which earlier links of the chain are switched on: each fix is sized for the photo as it stands now */
export function suggestTone(an: Analysis, st: ToneState): Tone {
  const P: Params = { ...DEF }, h = an.hist, n = an.n, p = an.p
  const lut = (): Float32Array => { const o = new Float32Array(256); for (let i = 0; i < 256; i++) o[i] = toneCurve(i, P, 1); return o }
  const frac = (L: Float32Array, lo: number, hi: number): number => { let s = 0; for (let i = 0; i < 256; i++) if (L[i] >= lo && L[i] <= hi) s += h[i]; return s / n }
  const med = p.p50 / 255, flat = p.p995 - p.p005 < 12 // a blank frame has nothing to stretch
  const backlit = med < 0.4 && p.p95 / 255 > 0.85, night = med < 0.2 && !(backlit && p.p90 / 255 > 0.5) // a big lit area means daylight
  const dusk = !night && an.hues.warm > 0.5 && med < 0.55, held = night || dusk // keep the lift small: night stays night, a sunset stays moody
  const f: Tone = { dusk, med, night, backlit, lo: p.p005 / 255, hi: p.p995 / 255, fracHi: 0, fracLo: 0 }
  if (flat) return f
  let target = med
  if (med < 0.4) target = med + (0.45 - med) * (backlit ? 0.4 : 0.85)
  else if (med > 0.6) target = med - (med - 0.6) * 0.5
  if (target !== med) {
    const dir = target > med ? 1 : -1
    let be = 0, bd = Math.abs(med - target)
    for (let k = 1; k <= 75; k++) { P.exposure = dir * k; const dd = Math.abs(toneCurve(p.p50, P, 1) - target); if (dd < bd - 1e-6) { bd = dd; be = dir * k } }
    if (held) be = Math.min(be, 15)
    be = Math.max(be, -30)
    P.exposure = Math.abs(be) >= 5 ? be : 0
    if (P.exposure) f.exposure = P.exposure
    /* never part of Fix all: exposure cannot bring back blown whites, and snow, sand and overcast skies are meant to be bright */
    if (P.exposure < 0) f.optional = true
  }
  P.exposure = st.exp ? f.exposure || 0 : 0
  let L = lut()
  const hi = L[Math.max(p.p995, p.pMx)], lo = L[p.p005]
  f.lo = lo; f.hi = hi
  if (hi < 0.94 && !held) { const wp = hi / 0.97; f.whites = Math.round(clamp((1 - wp) / 0.22 * 100, 0, 70)); if (f.whites < 5) delete f.whites }
  /* a lifted black point alone (whites already in place) may be a deliberate faded look: correct it only partly */
  if (lo > 0.055) { f.blacks = -Math.round(clamp((lo - 0.02) / 0.12 * 100, 0, night ? 20 : f.whites ? 70 : 30)); if (f.blacks > -5) delete f.blacks }
  /* where the lift is held back, the black point must not take away more than the lift gives */
  if (held) while (f.blacks && toneCurve(p.p50, { ...P, exposure: f.exposure || 0, blacks: f.blacks }, 1) < med) { f.blacks += 5; if (f.blacks > -5) delete f.blacks }
  P.whites = st.lev ? f.whites || 0 : 0; P.blacks = st.lev ? f.blacks || 0 : 0; L = lut()
  const fh = frac(L, 0.93, 2), fl = frac(L, -1, 0.09)
  f.fracHi = fh; f.fracLo = fl
  if (fh > 0.06) f.highlights = -Math.round(clamp(18 + fh * 220, 18, 60))
  if (!night && !dusk && (fl > 0.14 || backlit)) f.shadows = Math.round(clamp(15 + fl * 110 + (backlit ? 12 : 0), 15, 55))
  P.highlights = f.highlights || 0; P.shadows = f.shadows || 0; L = lut()
  const spread = L[p.p90] - L[p.p10]
  if (spread < 0.36 && !night) f.contrast = Math.round(clamp((0.44 - spread) * 130, 8, 26))
  return f
}

const LOOK_FOR: Record<LookReason, LookId> = { sunset: 'golden', duo: 'tealorange', aqua: 'clear', green: 'jungle', mono: 'bw', mixed: 'film' }

/* the fixes this photo gets by default, each one a switch */
export function makeBase(an: Analysis, st: ToneState): Base {
  const t = suggestTone(an, st), fixes: Fix[] = []
  if (t.exposure) fixes.push({ id: t.exposure > 0 ? 'brighten' : 'darken', p: { exposure: t.exposure }, on: !t.optional })
  const lv: Partial<Params> = {}
  for (const k of ['whites', 'blacks', 'contrast'] as const) if (t[k]) lv[k] = t[k]
  if (Object.keys(lv).length) fixes.push({ id: 'haze', p: lv, on: true })
  if (t.highlights || an.clipHi > 0.02) fixes.push({ id: 'highlights', p: { highlights: t.highlights || -30 }, on: an.clipHi > 0.02 || !t.optional })
  if (t.shadows) fixes.push({ id: 'shadows', p: { shadows: t.shadows }, on: true })
  const sunset = an.hues.warm > 0.5 && t.med < 0.55, wb = an.wbEst
  if (!sunset && wb && (Math.abs(wb.t) > 9 || Math.abs(wb.n) > 12)) {
    const tt = Math.round(clamp(wb.t * 0.7, -32, 32)), nn = Math.round(clamp(wb.n * 0.7, -25, 25)), p: Partial<Params> = {}
    if (Math.abs(tt) >= 4) p.temp = tt
    if (Math.abs(nn) >= 4) p.tint = nn
    const id: FixId = Math.abs(wb.t) > 9 ? (wb.t > 0 ? 'castBlue' : 'castYellow') : (wb.n > 0 ? 'castGreen' : 'castMagenta')
    /* a cool cast is nearly always a fault; a mild warm one is often the mood, so it is offered but left off */
    if (Object.keys(p).length) fixes.push({ id, p, on: id === 'castBlue' ? wb.t > 12 : id !== 'castYellow' && Math.abs(wb.n) > 16 })
  }
  if (an.sat < 0.2 && an.hues.chroma > 0.05) fixes.push({ id: 'richer', p: { vibrance: Math.round(clamp((0.3 - an.sat) * 200, 10, 28)) }, on: true })
  else if (an.sat > 0.62) fixes.push({ id: 'calmer', p: { saturation: -10 }, on: true })
  const hz = an.horizon, deg = hz.deg as number, span = hz.span as number
  if (hz.found && Math.abs(deg) >= 0.4) fixes.push({ id: 'level', angle: clamp(Math.round(-deg * 10) / 10, -15, 15), weak: span < 0.7, on: Math.abs(deg) <= 5 && span >= 0.7 }) // only a line right across the frame is trusted
  const h = an.hues
  const why: LookReason = sunset ? 'sunset' : h.aqua > 0.45 ? (h.warm > 0.12 ? 'duo' : 'aqua') : h.green > 0.4 ? 'green' : h.chroma < 0.05 ? 'mono' : 'mixed'
  const look = LOOK_FOR[why]
  return { fixes, look, stats: an, m: { tone: t, wbEst: wb, sat: an.sat, clipHi: an.clipHi, hues: h, pal: an.pal, horizon: hz, sunset, why } }
}

export function applyDefaults(ph: PhotoState): void {
  ph.adjust = { ...DEF }; ph.look = 'none'; ph.lookAmt = LOOK_AMT; ph.crop = { ...FULL }; ph.aspect = 'free'; ph.angle = 0; ph.fix = {}; ph.subj = null
  resize(ph) // nothing is corrected until the user asks
}

/* re-measure the tone fixes for the switches that are on now (Tonal range depends on Exposure, Highlights and Shadows on both) */
export function resize(ph: PhotoState): void {
  const base = ph.base as Base
  const b = makeBase(base.stats, { exp: !!(ph.fix.brighten || ph.fix.darken), lev: !!ph.fix.haze })
  base.fixes = b.fixes; base.m = b.m
}

/* recommended and not yet applied; a straighten angle set by hand counts as handled */
export const needsFix = (ph: PhotoState, f: Fix): boolean => f.on && !fixOn(ph, f) && !(f.id === 'level' && ph.angle !== 0)

/* switch on every recommended fix, or switch every fix off */
export function setFixes(ph: PhotoState, on: boolean): void {
  if (!on) {
    for (const f of (ph.base as Base).fixes) if (f.id === 'level') { if (ph.angle === f.angle) ph.angle = 0 } else ph.fix[f.id] = false
    ph.fix = {}; resize(ph); return
  }
  for (let pass = 0; pass < 3; pass++) { // a later fix can appear once an earlier one is on
    for (const f of (ph.base as Base).fixes) if (needsFix(ph, f)) { if (f.id === 'level') ph.angle = f.angle as number; else ph.fix[f.id] = true }
    resize(ph)
  }
}

/* measure once, on the untouched photo, so later straightening or cropping does not shift the advice */
export function initPhotoFrom(ph: PhotoState, an: Analysis): void {
  ph.angle = 0; ph.subj = null
  ph.base = makeBase(an, { exp: false, lev: false })
  applyDefaults(ph)
  ph.an = an; ph.anKey = anKeyOf(ph)
}
