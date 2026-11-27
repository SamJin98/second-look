/* GENERATED from legacy/index.html by tools/make-oracle.py. Do not edit.
   The pure functions of the original single-file page, used as the reference in parity tests. */
'use strict';
const window = { matchMedia: null };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const signed = (v, d = 0) => (v > 0 ? '+' : v < 0 ? '\u2212' : '') + Math.abs(v).toFixed(d);
/* ================= parameters ================= */
const DEF = { exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0, temp: 0, tint: 0,
  vibrance: 0, saturation: 0, aquaSat: 0, aquaHue: 0, aquaLum: 0, greenSat: 0, warmSat: 0,
  clarity: 0, fade: 0, vignette: 0, shHue: 210, shAmt: 0, hiHue: 40, hiAmt: 0 };
const fmtParam = (k, v) => (k === 'exposure' ? signed(v / 50, 2) + ' EV' : k === 'shHue' || k === 'hiHue' ? Math.round(v) + '°' : signed(v));
const GROUPS = [
  { title: 'g.light', items: [['exposure'], ['contrast'], ['highlights'], ['shadows'], ['whites'], ['blacks']] },
  { title: 'g.color', items: [['temp', 't-temp'], ['tint', 't-tint'], ['vibrance'], ['saturation']] },
  { title: 'g.blues', items: [['aquaSat'], ['aquaHue', 't-aqua'], ['aquaLum']] },
  { title: 'g.sat', items: [['greenSat'], ['warmSat']] },
  { title: 'g.texture', items: [['clarity'], ['fade', '', 0, 100], ['vignette', '', 0, 100]] },
  { title: 'g.split', fold: true, items: [['shHue', 't-hue', 0, 360], ['shAmt', '', 0, 100], ['hiHue', 't-hue', 0, 360], ['hiAmt', '', 0, 100]] },
];
const LOOKS = [
  { id: 'none', p: {} },
  { id: 'clear', p: { contrast: 14, whites: 8, blacks: -8, highlights: -12, vibrance: 28, aquaSat: 22, aquaHue: 18, clarity: 22 } },
  { id: 'tealorange', p: { contrast: 12, aquaHue: 40, aquaSat: 10, warmSat: 24, greenSat: -20, vibrance: 10, shHue: 190, shAmt: 24, hiHue: 38, hiAmt: 22 } },
  { id: 'golden', p: { temp: 22, tint: 6, highlights: -22, shadows: 14, warmSat: 24, vibrance: 12, hiHue: 42, hiAmt: 26, shHue: 260, shAmt: 8, fade: 10, vignette: 18 } },
  { id: 'deepblue', p: { temp: -8, contrast: 20, aquaLum: -34, aquaSat: 26, blacks: -10, clarity: 18, vignette: 14, vibrance: 8 } },
  { id: 'film', p: { contrast: -8, fade: 40, saturation: -12, vibrance: 10, highlights: -18, shadows: 12, temp: 8, greenSat: -18, aquaHue: 20, shHue: 160, shAmt: 12, hiHue: 45, hiAmt: 16, vignette: 10 } },
  { id: 'airy', p: { exposure: 14, contrast: -16, shadows: 26, highlights: -10, saturation: -14, vibrance: 6, temp: -6, fade: 22, aquaHue: 14, aquaLum: 8 } },
  { id: 'jungle', p: { contrast: 14, greenSat: 14, aquaSat: -6, temp: 6, blacks: -10, shadows: 8, clarity: 20, shHue: 150, shAmt: 10, vignette: 20, vibrance: 10 } },
  { id: 'bw', p: { saturation: -100, contrast: 24, clarity: 20, blacks: -8, fade: 6 } },
];
const LOOK_AMT = 70;
/* crop shapes: null = free, 0 = same as the photo, otherwise width / height */
const RATIOS = { free: null, orig: 0, '1:1': 1, '4:5': 4 / 5, '3:4': 3 / 4, '3:2': 3 / 2, '16:9': 16 / 9, '9:16': 9 / 16 };
const OVERLAYS = ['none', 'thirds', 'phi', 'diag', 'spiral', 'center'];
const FULL = { x: 0, y: 0, w: 1, h: 1 };

const state = { photos: [], cur: -1, tab: 'diag', compare: false, overlay: 'thirds', spiral: 0 };
const cur = () => state.photos[state.cur];
let uid = 0;

const anKeyOf = (ph) => ph.id + '|' + ph.angle + '|' + (ph.subj ? ph.subj.x.toFixed(3) + ',' + ph.subj.y.toFixed(3) : '');
const fixOn = (ph, f) => (f.id === 'level' ? ph.angle === f.angle : !!ph.fix[f.id]);
const isSplit = (k) => /^(sh|hi)(Hue|Amt)$/.test(k);
/* what the switched-on fixes and the chosen style add to each slider, plus the style's own tints */
function layers(ph, lookId, amt) {
  const add = {}; for (const k in DEF) add[k] = 0;
  if (ph.base) for (const f of ph.base.fixes) if (f.p && ph.fix[f.id]) for (const k in f.p) add[k] += f.p[k];
  const L = LOOKS.find((l) => l.id === (lookId ?? ph.look)), s = (amt ?? ph.lookAmt) / 100, shT = [], hiT = [];
  if (L && s > 0) {
    for (const k in L.p) if (!isSplit(k)) add[k] += L.p[k] * s;
    if (L.p.saturation <= -100) add.saturation = -100; // a black-and-white style is black and white at any strength
    if (L.p.shAmt) shT.push([L.p.shHue, L.p.shAmt * s]);
    if (L.p.hiAmt) hiT.push([L.p.hiHue, L.p.hiAmt * s]);
  }
  return { add, shT, hiT };
}
function finalParams(ph, lookId, amt) {
  const { add, shT, hiT } = layers(ph, lookId, amt), P = { ...ph.adjust };
  for (const k in add) if (!isSplit(k)) P[k] += add[k];
  P.shT = [[P.shHue, P.shAmt], ...shT]; P.hiT = [[P.hiHue, P.hiAmt], ...hiT];
  return P;
}

/* ================= color pipeline ================= */
const LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) { const x = i / 255; LIN[i] = x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }
const toSrgb = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);

function wbGains(P) {
  const t = P.temp / 100, n = P.tint / 100;
  const r = Math.exp(0.35 * t), b = Math.exp(-0.35 * t), g = Math.exp(-0.25 * n);
  const m = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [r / m, g / m, b / m];
}
function toneCurve(i, P, gain) {
  const ev = Math.pow(2, P.exposure / 50), g = gain * Math.max(ev, 1);
  let l0 = LIN[i];
  if (ev < 1) l0 = Math.min(1, ev * l0 / (1 - (1 - ev) * l0)); // darkening pulls the midtones down but leaves white white (rounding can land a hair above 1, and pow of a negative is NaN)
  const l = g >= 1 ? 1 - Math.pow(1 - l0, g) : l0 * g; // brightening keeps a soft shoulder
  let x = toSrgb(l);
  const bp = -clamp(P.blacks, -100, 100) / 100 * 0.12, wp = 1 - clamp(P.whites, -100, 100) / 100 * 0.22;
  x = clamp((x - bp) / (wp - bp), 0, 1);
  const sh = clamp(P.shadows, -100, 100) / 100, hi = clamp(P.highlights, -100, 100) / 100;
  x = clamp(x + sh * (sh < 0 ? 1 : 1.4) * x * Math.pow(1 - x, 3) + hi * (hi > 0 ? 1 : 1.4) * (1 - x) * x * x * x, 0, 1);
  const p = Math.pow(2, clamp(P.contrast, -100, 100) / 100 * 0.9);
  x = x < 0.5 ? 0.5 * Math.pow(2 * x, p) : 1 - 0.5 * Math.pow(2 * (1 - x), p);
  const f = clamp(P.fade, 0, 100) / 100;
  return x * (1 - 0.16 * f) + 0.11 * f;
}
function buildLUTs(P) {
  const [gr, gg, gb] = wbGains(P);
  const r = new Float32Array(256), g = new Float32Array(256), b = new Float32Array(256);
  for (let i = 0; i < 256; i++) { r[i] = toneCurve(i, P, gr) * 255; g[i] = toneCurve(i, P, gg) * 255; b[i] = toneCurve(i, P, gb) * 255; }
  return { r, g, b };
}
function hueRgb(h) {
  const f = (n) => { const k = (n + h / 60) % 6; return 1 - Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5), f(3), f(1)];
}
function tintSum(list) {
  const o = [0, 0, 0];
  for (const [h, amt] of list) {
    const a = clamp(amt, 0, 100); if (!a) continue;
    const c = hueRgb(((h % 360) + 360) % 360), y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], k = a / 100 * 70;
    o[0] += (c[0] - y) * k; o[1] += (c[1] - y) * k; o[2] += (c[2] - y) * k;
  }
  return o;
}
const band = (h, a, b, c, d) => (h <= a || h >= d ? 0 : h < b ? (h - a) / (b - a) : h <= c ? 1 : (d - h) / (d - c));

/* src/dst: RGBA rows y0..y0+h of an image that is w × H overall. Safe in place. */
function process(src, dst, w, h, y0, H, P, L, blur) {
  const lr = L.r, lg = L.g, lb = L.b;
  const sat = Math.max(0, 1 + P.saturation / 100), vib = P.vibrance / 100;
  const aS = P.aquaSat / 100, aH = P.aquaHue / 100, aL = P.aquaLum / 100, gS = P.greenSat / 100, wS = P.warmSat / 100;
  const useSel = aS || aH || aL || gS || wS;
  const cl = blur ? P.clarity / 100 * 0.9 : 0;
  const vg = clamp(P.vignette, 0, 100) / 100 * 0.7;
  const ts = tintSum(P.shT || []), th = tintSum(P.hiT || []);
  const split = ts[0] || ts[1] || ts[2] || th[0] || th[1] || th[2];
  let bx0, btx;
  if (cl) {
    bx0 = new Int32Array(w); btx = new Float32Array(w);
    for (let x = 0; x < w; x++) { const fx = clamp((x + 0.5) / w * blur.w - 0.5, 0, blur.w - 1.001); bx0[x] = fx | 0; btx[x] = fx - (fx | 0); }
  }
  for (let y = 0; y < h; y++) {
    const gy = (y0 + y + 0.5) / H, dy = (gy - 0.5) * 2;
    let by0 = 0, bty = 0, brow0 = 0, brow1 = 0;
    if (cl) { const fy = clamp(gy * blur.h - 0.5, 0, blur.h - 1.001); by0 = fy | 0; bty = fy - by0; brow0 = by0 * blur.w; brow1 = brow0 + blur.w; }
    let i = y * w * 4;
    for (let x = 0; x < w; x++, i += 4) {
      const sr = src[i], sg = src[i + 1], sb = src[i + 2];
      let r = lr[sr], g = lg[sg], b = lb[sb];
      let Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (cl) {
        const bd = blur.d, x0 = bx0[x], tx = btx[x];
        const bl = (bd[brow0 + x0] * (1 - tx) + bd[brow0 + x0 + 1] * tx) * (1 - bty) + (bd[brow1 + x0] * (1 - tx) + bd[brow1 + x0 + 1] * tx) * bty;
        const yn = clamp(Y / 127.5 - 1, -1, 1), add = cl * (0.2126 * sr + 0.7152 * sg + 0.0722 * sb - bl) * (1 - yn * yn);
        r += add; g += add; b += add; Y += add;
      }
      const mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b), c = mx - mn;
      let k = sat;
      if (vib) k *= Math.max(0, 1 + vib * (1 - (mx > 1 ? c / mx : 0)));
      if (useSel && c > 6) {
        let hh = mx === r ? (g - b) / c : mx === g ? (b - r) / c + 2 : (r - g) / c + 4;
        hh *= 60; if (hh < 0) hh += 360;
        const cw = c >= 40 ? 1 : (c - 6) / 34; // ramps up from zero, so pale skies get no hard edge
        const wa = band(hh, 150, 178, 245, 272) * cw;
        const wg = band(hh, 58, 80, 140, 165) * cw;
        const ww = (hh > 180 ? band(hh, 340, 358, 361, 362) : band(hh, -1, 0, 50, 72)) * cw;
        k *= Math.max(0, 1 + aS * wa + gS * wg + wS * ww);
        if (wa > 0) {
          if (aH) g += aH * wa * c * 0.45;
          if (aL) { const m = Math.max(0, 1 + aL * 0.5 * wa); r *= m; g *= m; b *= m; }
          Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        }
      }
      if (k !== 1) { r = Y + (r - Y) * k; g = Y + (g - Y) * k; b = Y + (b - Y) * k; }
      if (split) {
        const yn = clamp(Y / 255, 0, 1), a = (1 - yn) * (1 - yn), bb = yn * yn;
        r += ts[0] * a + th[0] * bb; g += ts[1] * a + th[1] * bb; b += ts[2] * a + th[2] * bb;
      }
      if (vg) { const dx = ((x + 0.5) / w - 0.5) * 2, d2 = (dx * dx + dy * dy) / 2, m = 1 - vg * d2 * d2; r *= m; g *= m; b *= m; }
      dst[i] = r; dst[i + 1] = g; dst[i + 2] = b; dst[i + 3] = 255;
    }
  }
}
function boxBlur(a, W, H, r) {
  const t = new Float32Array(a.length), o = new Float32Array(a.length), n = 2 * r + 1;
  for (let y = 0; y < H; y++) {
    const row = y * W; let s = 0;
    for (let x = -r; x <= r; x++) s += a[row + clamp(x, 0, W - 1)];
    for (let x = 0; x < W; x++) { t[row + x] = s / n; s += a[row + Math.min(W - 1, x + r + 1)] - a[row + Math.max(0, x - r)]; }
  }
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += t[clamp(y, 0, H - 1) * W + x];
    for (let y = 0; y < H; y++) { o[y * W + x] = s / n; s += t[Math.min(H - 1, y + r + 1) * W + x] - t[Math.max(0, y - r) * W + x]; }
  }
  return o;
}
/* low-res blurred luma used by clarity; the same map serves preview and full-size export */
function blurLuma(l, w, h) { return { w, h, d: boxBlur(boxBlur(l, w, h, 6), w, h, 6) }; }

/* ================= geometry ================= */
/* The frame is the largest same-aspect rectangle inside the rotated image; crop is normalized to it. */
function frameDims(iw, ih, angle) {
  const a = Math.abs(angle) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const k = Math.min(iw / (iw * c + ih * s), ih / (iw * s + ih * c));
  return { fw: iw * k, fh: ih * k };
}
/* fills exactly outW × outH; the image is overscanned by a pixel so edges never come out transparent */
/* Largest picture we try to save. Phones (iOS Safari above all) refuse canvases beyond about 16 megapixels;
   desktop browsers take far more, so there the photo is saved at full size. Lowered at run time if a canvas fails. */
const PHONE_PX = 16e6;
let maxPx = window.matchMedia && matchMedia('(pointer: coarse)').matches ? PHONE_PX : 100e6;
function outSize(iw, ih, angle, crop) {
  const { fw, fh } = frameDims(iw, ih, angle);
  const w = crop.w * fw, h = crop.h * fh, k = w * h > maxPx ? Math.sqrt(maxPx / (w * h)) : 1;
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}
const ratioN = (ph) => { const r = RATIOS[ph.aspect]; return r == null ? null : r === 0 ? 1 : r * ph.h / ph.w; };

/* ================= analysis (fixed rules only) ================= */
function percentile(hist, total, q) { let s = 0; const t = total * q; for (let i = 0; i < 256; i++) { s += hist[i]; if (s >= t) return i; } return 255; }

function detectHorizon(lum, W, H) {
  const gyA = new Float32Array(W * H), gh = new Uint32Array(256);
  let cnt = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    const gy = lum[i + W - 1] + 2 * lum[i + W] + lum[i + W + 1] - lum[i - W - 1] - 2 * lum[i - W] - lum[i - W + 1];
    const gx = lum[i - W + 1] + 2 * lum[i + 1] + lum[i + W + 1] - lum[i - W - 1] - 2 * lum[i - 1] - lum[i + W - 1];
    const a = Math.abs(gy);
    if (a > 1.6 * Math.abs(gx) && a > 12) { gyA[i] = a; gh[Math.min(255, a >> 2)]++; cnt++; }
  }
  if (cnt < W) return { found: false };
  const keep = Math.min(cnt, W * H * 0.07); let thr = 255, acc = 0;
  for (; thr > 0; thr--) { acc += gh[thr]; if (acc >= keep) break; }
  const xs = [], ys = [], ws = []; let wsum = 0;
  const cx = (W - 1) / 2, cy = (H - 1) / 2;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const a = gyA[y * W + x];
    if (a >= thr * 4) { const wv = Math.min(a, 240); xs.push(x - cx); ys.push(y - cy); ws.push(wv); wsum += wv; }
  }
  const n = xs.length; if (n < W * 0.5) return { found: false };
  const off = H + W, bins = new Float32Array(2 * off + 2);
  const scores = []; let best = -1, bestI = 0, bestRho = 0;
  for (let ai = 0, deg = -12; deg <= 12.001; deg += 0.25, ai++) {
    const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
    bins.fill(0);
    for (let j = 0; j < n; j++) { const b = Math.round(ys[j] * c - xs[j] * s) + off; if (b > 0 && b < bins.length - 1) bins[b] += ws[j]; }
    let pk = 0, pb = 0;
    for (let b = 1; b < bins.length - 1; b++) { const v = bins[b - 1] + bins[b] + bins[b + 1]; if (v > pk) { pk = v; pb = b; } }
    scores.push(pk);
    if (pk > best) { best = pk; bestI = ai; bestRho = pb - off; }
  }
  let deg = -12 + bestI * 0.25;
  if (bestI > 0 && bestI < scores.length - 1) {
    const a = scores[bestI - 1], b = scores[bestI], c = scores[bestI + 1], den = a - 2 * b + c;
    if (den < 0) deg += 0.25 * clamp(0.5 * (a - c) / den, -0.5, 0.5);
  }
  const conf = best / ((wsum / n) * W);
  const sorted = scores.slice().sort((a, b) => a - b), med = sorted[sorted.length >> 1];
  const pos = (cy + bestRho / Math.cos(deg * Math.PI / 180)) / (H - 1);
  /* an edge at the very limit of the search range is not a horizon we can trust */
  const tb = (-12 + bestI * 0.25) * Math.PI / 180, cB = Math.cos(tb), sB = Math.sin(tb), cols = new Uint8Array(W); let span = 0;
  for (let j = 0; j < n; j++) if (Math.abs(ys[j] * cB - xs[j] * sB - bestRho) <= 2) { const x = Math.round(xs[j] + cx); if (!cols[x]) { cols[x] = 1; span++; } }
  return { found: conf > 1.1 && best > med * 1.25 && pos > 0.08 && pos < 0.92 && Math.abs(deg) < 11.5 && span >= W * 0.55, deg, pos, conf, span: span / W };
}

function integral(a, W, H) {
  const I = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += a[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row; } }
  return I;
}
const rsum = (I, W, x0, y0, x1, y1) => I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0];

function scoreCrop(an, r) {
  const s = an.sal, W = s.w, H = s.h;
  const x0 = clamp(Math.round(r.x * W), 0, W - 4), y0 = clamp(Math.round(r.y * H), 0, H - 4);
  const x1 = clamp(Math.round((r.x + r.w) * W), x0 + 4, W), y1 = clamp(Math.round((r.y + r.h) * H), y0 + 4, H);
  const m = rsum(s.I, W, x0, y0, x1, y1);
  const keep = s.tot > 0 ? clamp(m / s.tot, 0, 1) : 1;
  let comp = 0.5; const hasSubj = an.subject.strong;
  if (hasSubj) {
    const sx = (an.subject.x - r.x) / r.w, sy = (an.subject.y - r.y) / r.h;
    if (sx < 0.04 || sx > 0.96 || sy < 0.04 || sy > 0.96) comp = 0;
    else {
      let dp = 9, dl = 9;
      for (const p of [1 / 3, 2 / 3]) { dl = Math.min(dl, Math.abs(sx - p), Math.abs(sy - p)); for (const q of [1 / 3, 2 / 3]) dp = Math.min(dp, Math.hypot(sx - p, sy - q)); }
      comp = Math.max(Math.exp(-((dp / 0.11) ** 2)), 0.62 * Math.exp(-((dl / 0.05) ** 2)), 0.6 * Math.exp(-((Math.hypot(sx - 0.5, sy - 0.5) / 0.07) ** 2)), 0.12);
    }
  }
  const bx = Math.max(1, Math.round((x1 - x0) * 0.06)), by = Math.max(1, Math.round((y1 - y0) * 0.06));
  const inner = rsum(s.I, W, x0 + bx, y0 + by, x1 - bx, y1 - by);
  const aAll = (x1 - x0) * (y1 - y0), aIn = (x1 - x0 - 2 * bx) * (y1 - y0 - 2 * by);
  const dens = m > 0 && aAll > aIn ? ((m - inner) / (aAll - aIn)) / (m / aAll) : 1;
  const clean = clamp(1.45 - dens * 0.75, 0, 1);
  let hz = null;
  if (an.horizon.found) {
    const hy = (an.horizon.pos - r.y) / r.h;
    if (hy > 0.03 && hy < 0.97) hz = Math.max(Math.exp(-((Math.min(Math.abs(hy - 1 / 3), Math.abs(hy - 2 / 3)) / 0.07) ** 2)), 0.1);
  }
  const score = hz === null ? 0.55 * comp + 0.27 * keep + 0.18 * clean : 0.42 * comp + 0.22 * keep + 0.14 * clean + 0.22 * hz;
  return { score, comp, keep, clean, hz, hasSubj };
}
/* Connected region of strong local contrast around a seed cell, as a box in 0..1. Null when it is not a compact thing. */
function growBox(cm, sw, sh, sx, sy, lenient) {
  let bi = -1, bv = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const x = clamp(sx + dx, 0, sw - 1), y = clamp(sy + dy, 0, sh - 1), j = y * sw + x;
    if (cm[j] > bv) { bv = cm[j]; bi = j; }
  }
  if (bi < 0 || !(bv > 0)) return null;
  const thr = bv * 0.45, seen = new Uint8Array(sw * sh), stack = [bi]; seen[bi] = 1;
  let x0 = sw, y0 = sh, x1 = 0, y1 = 0, cnt = 0;
  while (stack.length) {
    const j = stack.pop(), x = j % sw, y = (j / sw) | 0; cnt++;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (x > 0 && !seen[j - 1] && cm[j - 1] >= thr) { seen[j - 1] = 1; stack.push(j - 1); }
    if (x < sw - 1 && !seen[j + 1] && cm[j + 1] >= thr) { seen[j + 1] = 1; stack.push(j + 1); }
    if (y > 0 && !seen[j - sw] && cm[j - sw] >= thr) { seen[j - sw] = 1; stack.push(j - sw); }
    if (y < sh - 1 && !seen[j + sw] && cm[j + sw] >= thr) { seen[j + sw] = 1; stack.push(j + sw); }
  }
  const bw = (x1 - x0 + 1) / sw, bh = (y1 - y0 + 1) / sh;
  if (cnt < 4 || cnt / (sw * sh) > (lenient ? 0.45 : 0.3) || bw > 0.75 || bh > 0.9) return null;
  return { x0: x0 / sw, y0: y0 / sh, x1: (x1 + 1) / sw, y1: (y1 + 1) / sh };
}
/* One suggested rectangle for a shape ("tight" = the photo's own shape, smaller than the full frame).
   With a subject: never cut it, and keep it where the photographer put it. Which way a person faces
   cannot be told by rules, so the subject is never pushed to one side.
   Without one: search for the rectangle that scores best on content, edges and horizon placement. */
function cropFor(an, ph, key) {
  const tight = key === 'tight', r0 = tight ? 0 : RATIOS[key], rN = r0 === 0 ? 1 : r0 * ph.h / ph.w;
  const mw = rN >= 1 ? 1 : rN, mh = rN >= 1 ? 1 / rN : 1, B = an.subject.box;
  if (B) {
    const bw = B.x1 - B.x0, bh = B.y1 - B.y0, cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2;
    /* what must stay inside: generous above (heads), modest at the sides, a little below */
    const px0 = Math.max(0, B.x0 - 0.3 * bw), px1 = Math.min(1, B.x1 + 0.3 * bw), py0 = Math.max(0, B.y0 - 0.3 * bh), py1 = Math.min(1, B.y1 + 0.08 * bh);
    const fit = (pos, size, lo, hi, b0, b1, keepStart) => {
      if (hi - lo <= size) { if (pos > lo) pos = lo; if (pos + size < hi) pos = hi - size; }
      else if (b1 - b0 <= size) pos = clamp(keepStart ? lo : (lo + hi) / 2 - size / 2, b1 - size, b0); // the padding does not fit but the subject does
      else pos = keepStart ? lo : (b0 + b1) / 2 - size / 2; // the subject itself does not fit: keep its top
      return clamp(pos, 0, 1 - size);
    };
    const s = tight ? clamp(Math.max(bh / 0.6, bw / 0.5, px1 - px0, py1 - py0), 0.5, 0.9) : 1, w = mw * s, h = mh * s;
    return { x: fit(cx - cx * w, w, px0, px1, B.x0, B.x1, false), y: fit(cy - cy * h, h, py0, py1, B.y0, B.y1, true), w, h };
  }
  let best = null;
  for (const sc of tight ? [0.9, 0.82, 0.74, 0.66, 0.6] : [1, 0.92, 0.84, 0.76, 0.68, 0.6]) {
    const w = mw * sc, h = mh * sc, nx = w < 0.999 ? 20 : 0, ny = h < 0.999 ? 20 : 0;
    for (let iy = 0; iy <= ny; iy++) for (let ix = 0; ix <= nx; ix++) {
      const r = { x: nx ? (1 - w) * ix / nx : 0, y: ny ? (1 - h) * iy / ny : 0, w, h };
      const v = scoreCrop(an, r).score * Math.pow(sc, 0.35);
      if (!best || v > best.v) best = { v, rect: r };
    }
  }
  return best.rect;
}
const suggestCrops = (an, ph) => ['tight', '4:5', '1:1', '16:9', '9:16'].map((key) => ({ key, aspect: key === 'tight' ? 'orig' : key, rect: cropFor(an, ph, key) }));

function analyzePixels(d, W, H, ph) {
  const n = W * H;
  const lum = new Float32Array(n), hist = new Float64Array(256), histMx = new Float64Array(256);
  let clipHi = 0, satSum = 0, satN = 0, chroN = 0, fAqua = 0, fGreen = 0, fWarm = 0, chroTot = 0, nN = 0, nR = 0, nG = 0, nB = 0;
  const hw = new Float64Array(36), hc = new Float64Array(36), hr = new Float64Array(36), hg = new Float64Array(36), hb = new Float64Array(36);
  for (let i = 0, j = 0; j < n; i += 4, j++) {
    const r = d[i], g = d[i + 1], b = d[i + 2], Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lum[j] = Y; hist[Math.min(255, Y | 0)]++;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), ch = mx - mn;
    if (mn >= 250) clipHi++;
    histMx[mx]++;
    if (Y > 25 && Y < 242) { satSum += mx ? ch / mx : 0; satN++; }
    if (ch > 26) {
      let hh = mx === r ? (g - b) / ch : mx === g ? (b - r) / ch + 2 : (r - g) / ch + 4; hh *= 60; if (hh < 0) hh += 360;
      chroN++; chroTot += ch;
      const bi = Math.min(35, (hh / 10) | 0); hw[bi] += ch; hc[bi]++; hr[bi] += r; hg[bi] += g; hb[bi] += b;
      if (hh >= 160 && hh < 262) fAqua += ch; else if (hh >= 65 && hh < 160) fGreen += ch; else if (hh < 62 || hh >= 335) fWarm += ch;
    } else { nN++; nR += r; nG += g; nB += b; }
  }
  const p = { pMx: percentile(histMx, n, 0.995) }; for (const [k, q] of [['p005', 0.005], ['p10', 0.1], ['p50', 0.5], ['p90', 0.9], ['p95', 0.95], ['p995', 0.995]]) p[k] = percentile(hist, n, q);
  /* white point: average of the brightest, not-too-colorful, unclipped pixels */
  const NB = 14, wq = new Float64Array(NB * 4), yT = Math.max(p.p95, 100); let wn = 0;
  for (let i = 0, j = 0; j < n; i += 4, j++) {
    if (lum[j] < yT) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), st = (mx - mn) / mx;
    if (mx >= 250 || st > 0.14) continue; // pale sky and sand are not white
    const k = Math.min(NB - 1, (st * 100) | 0) * 4; wq[k]++; wq[k + 1] += LIN[r]; wq[k + 2] += LIN[g]; wq[k + 3] += LIN[b]; wn++;
  }
  let wr = 0, wg = 0, wb = 0, wc = 0; // a real cast tints even the most neutral of them
  for (let k = 0; k < NB * 4 && wc < wn * 0.25; k += 4) { wc += wq[k]; wr += wq[k + 1]; wg += wq[k + 2]; wb += wq[k + 3]; }
  const hues = chroTot ? { aqua: fAqua / chroTot, green: fGreen / chroTot, warm: fWarm / chroTot, chroma: chroN / n } : { aqua: 0, green: 0, warm: 0, chroma: 0 };
  let wbEst = null;
  if (wn > n * 0.008 && wr > 0 && wg > 0 && wb > 0) wbEst = { t: Math.log(wb / wr) / 0.7 * 100, n: Math.log(wg / Math.sqrt(wr * wb)) / 0.25 * 100 };

  /* palette: the strongest hue clusters plus the neutral remainder */
  const pal = [], used = new Uint8Array(36);
  for (let it = 0; it < 4; it++) {
    let bi = -1, bv = 0; for (let k = 0; k < 36; k++) if (!used[k] && hw[k] > bv) { bv = hw[k]; bi = k; }
    if (bi < 0) break;
    let cN = 0, r = 0, g = 0, b = 0;
    for (let o = -2; o <= 2; o++) { const k = (bi + o + 36) % 36; if (used[k]) continue; used[k] = 1; cN += hc[k]; r += hr[k]; g += hg[k]; b += hb[k]; }
    if (cN / n > 0.025) pal.push({ share: cN / n, rgb: [r / cN, g / cN, b / cN] });
  }
  if (nN / n > 0.04) pal.push({ share: nN / n, rgb: [nR / nN, nG / nN, nB / nN] });
  pal.sort((a, b) => b.share - a.share);

  const horizon = detectHorizon(lum, W, H);

  /* saliency at half resolution: distance from the average color + edge strength */
  const sw = W >> 1, sh = H >> 1, m = sw * sh, cl = new Float32Array(m), ca = new Float32Array(m), cb = new Float32Array(m);
  let mL = 0, mA = 0, mB = 0;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    let r = 0, g = 0, b = 0;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const i = ((y * 2 + dy) * W + x * 2 + dx) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const j = y * sw + x; cl[j] = (r + g + b) / 12; ca[j] = (r - g) / 4; cb[j] = ((r + g) / 2 - b) / 4;
    mL += cl[j]; mA += ca[j]; mB += cb[j];
  }
  mL /= m; mA /= m; mB /= m;
  const sc1 = new Float32Array(m), se = new Float32Array(m); let a1 = 0, a2 = 0;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const j = y * sw + x;
    sc1[j] = Math.sqrt(0.25 * (cl[j] - mL) ** 2 + (ca[j] - mA) ** 2 + (cb[j] - mB) ** 2); a1 += sc1[j];
    if (x > 0 && y > 0 && x < sw - 1 && y < sh - 1) { se[j] = Math.abs(cl[j + 1] - cl[j - 1]) + Math.abs(cl[j + sw] - cl[j - sw]); a2 += se[j]; }
  }
  a1 = a1 / m || 1; a2 = a2 / m || 1;
  let sal = new Float32Array(m);
  for (let j = 0; j < m; j++) sal[j] = 0.6 * Math.min(sc1[j] / (a1 * 3), 1) + 0.4 * Math.min(se[j] / (a2 * 4), 1);
  sal = boxBlur(sal, sw, sh, 2);
  /* the subject: where a patch differs most from its own surroundings (so even texture, like a field, does not count) */
  const rS = Math.max(1, Math.round(Math.max(sw, sh) * 0.015)), rL = Math.max(4, Math.round(Math.max(sw, sh) * 0.13));
  const sL = boxBlur(cl, sw, sh, rS), sA = boxBlur(ca, sw, sh, rS), sB = boxBlur(cb, sw, sh, rS);
  const lL = boxBlur(cl, sw, sh, rL), lA = boxBlur(ca, sw, sh, rL), lB = boxBlur(cb, sw, sh, rL);
  const cs = new Float32Array(m); let csAvg = 0;
  for (let j = 0; j < m; j++) { cs[j] = Math.sqrt(0.5 * (sL[j] - lL[j]) ** 2 + (sA[j] - lA[j]) ** 2 + (sB[j] - lB[j]) ** 2); csAvg += cs[j]; }
  csAvg = csAvg / m || 1;
  const br = Math.max(2, Math.round(Math.max(sw, sh) * 0.04)), blob = boxBlur(cs, sw, sh, br);
  let pk = 0, pj = 0; for (let j = 0; j < m; j++) if (blob[j] > pk) { pk = blob[j]; pj = j; }
  const strong = pk > csAvg * 2 && pk > 6; // the floor keeps border bias on a smooth gradient from counting
  const auto = strong ? growBox(cs, sw, sh, pj % sw, (pj / sw) | 0, false) : null;
  let subject;
  if (ph.subj) {
    const t = ph.subj, sx = clamp(Math.floor(t.x * sw), 0, sw - 1), sy = clamp(Math.floor(t.y * sh), 0, sh - 1);
    const inAuto = auto && t.x >= auto.x0 && t.x <= auto.x1 && t.y >= auto.y0 && t.y <= auto.y1;
    const box = (inAuto ? auto : growBox(cs, sw, sh, sx, sy, true)) || { x0: Math.max(0, t.x - 0.07), x1: Math.min(1, t.x + 0.07), y0: Math.max(0, t.y - 0.1), y1: Math.min(1, t.y + 0.1) };
    subject = { x: t.x, y: t.y, strong: true, box };
  } else subject = auto ? { x: (auto.x0 + auto.x1) / 2, y: (auto.y0 + auto.y1) / 2, strong: true, box: auto } : { x: ((pj % sw) + 0.5) / sw, y: (((pj / sw) | 0) + 0.5) / sh, strong: false, box: null }; // a peak that is not a compact thing is not a subject
  let tot = 0; for (let j = 0; j < m; j++) tot += sal[j];

  const an = { hist, n, p, clipHi: clipHi / n, sat: satN ? satSum / satN : 0, hues, wbEst, pal, horizon, subject, sal: { w: sw, h: sh, I: integral(sal, sw, sh), tot } };
  an.crops = suggestCrops(an, ph);
  return an;
}

/* st says which earlier links of the chain are switched on: each fix is sized for the photo as it stands now */
function suggestTone(an, st) {
  const P = { ...DEF }, f = {}, h = an.hist, n = an.n, p = an.p;
  const lut = () => { const o = new Float32Array(256); for (let i = 0; i < 256; i++) o[i] = toneCurve(i, P, 1); return o; };
  const frac = (L, lo, hi) => { let s = 0; for (let i = 0; i < 256; i++) if (L[i] >= lo && L[i] <= hi) s += h[i]; return s / n; };
  const med = p.p50 / 255, flat = p.p995 - p.p005 < 12; // a blank frame has nothing to stretch
  const backlit = med < 0.4 && p.p95 / 255 > 0.85, night = med < 0.2 && !(backlit && p.p90 / 255 > 0.5); // a big lit area means daylight
  const dusk = !night && an.hues.warm > 0.5 && med < 0.55, held = night || dusk; f.dusk = dusk; // keep the lift small: night stays night, a sunset stays moody
  f.med = med; f.night = night; f.backlit = backlit; f.lo = p.p005 / 255; f.hi = p.p995 / 255; f.fracHi = 0; f.fracLo = 0;
  if (flat) return f;
  let target = med;
  if (med < 0.4) target = med + (0.45 - med) * (backlit ? 0.4 : 0.85);
  else if (med > 0.6) target = med - (med - 0.6) * 0.5;
  if (target !== med) {
    const dir = target > med ? 1 : -1; let be = 0, bd = Math.abs(med - target);
    for (let k = 1; k <= 75; k++) { P.exposure = dir * k; const dd = Math.abs(toneCurve(p.p50, P, 1) - target); if (dd < bd - 1e-6) { bd = dd; be = dir * k; } }
    if (held) be = Math.min(be, 15);
    be = Math.max(be, -30);
    P.exposure = Math.abs(be) >= 5 ? be : 0;
    if (P.exposure) f.exposure = P.exposure;
    /* never part of Fix all: exposure cannot bring back blown whites, and snow, sand and overcast skies are meant to be bright */
    if (P.exposure < 0) f.optional = true;
  }
  P.exposure = st.exp ? f.exposure || 0 : 0;
  let L = lut();
  const hi = L[Math.max(p.p995, p.pMx)], lo = L[p.p005];
  f.lo = lo; f.hi = hi;
  if (hi < 0.94 && !held) { const wp = hi / 0.97; f.whites = Math.round(clamp((1 - wp) / 0.22 * 100, 0, 70)); if (f.whites < 5) delete f.whites; }
  /* a lifted black point alone (whites already in place) may be a deliberate faded look: correct it only partly */
  if (lo > 0.055) { f.blacks = -Math.round(clamp((lo - 0.02) / 0.12 * 100, 0, night ? 20 : f.whites ? 70 : 30)); if (f.blacks > -5) delete f.blacks; }
  /* where the lift is held back, the black point must not take away more than the lift gives */
  if (held) while (f.blacks && toneCurve(p.p50, { ...P, exposure: f.exposure || 0, blacks: f.blacks }, 1) < med) { f.blacks += 5; if (f.blacks > -5) delete f.blacks; }
  P.whites = st.lev ? f.whites || 0 : 0; P.blacks = st.lev ? f.blacks || 0 : 0; L = lut();
  const fh = frac(L, 0.93, 2), fl = frac(L, -1, 0.09);
  f.fracHi = fh; f.fracLo = fl;
  if (fh > 0.06) f.highlights = -Math.round(clamp(18 + fh * 220, 18, 60));
  if (!night && !dusk && (fl > 0.14 || backlit)) f.shadows = Math.round(clamp(15 + fl * 110 + (backlit ? 12 : 0), 15, 55));
  P.highlights = f.highlights || 0; P.shadows = f.shadows || 0; L = lut();
  const spread = L[p.p90] - L[p.p10];
  if (spread < 0.36 && !night) f.contrast = Math.round(clamp((0.44 - spread) * 130, 8, 26));
  return f;
}

/* the fixes this photo gets by default, each one a switch */
function makeBase(an, st) {
  const t = suggestTone(an, st), fixes = [];
  if (t.exposure) fixes.push({ id: t.exposure > 0 ? 'brighten' : 'darken', p: { exposure: t.exposure }, on: !t.optional });
  const lv = {}; for (const k of ['whites', 'blacks', 'contrast']) if (t[k]) lv[k] = t[k];
  if (Object.keys(lv).length) fixes.push({ id: 'haze', p: lv, on: true });
  if (t.highlights || an.clipHi > 0.02) fixes.push({ id: 'highlights', p: { highlights: t.highlights || -30 }, on: an.clipHi > 0.02 || !t.optional });
  if (t.shadows) fixes.push({ id: 'shadows', p: { shadows: t.shadows }, on: true });
  const sunset = an.hues.warm > 0.5 && t.med < 0.55, wb = an.wbEst;
  if (!sunset && wb && (Math.abs(wb.t) > 9 || Math.abs(wb.n) > 12)) {
    const tt = Math.round(clamp(wb.t * 0.7, -32, 32)), nn = Math.round(clamp(wb.n * 0.7, -25, 25)), p = {};
    if (Math.abs(tt) >= 4) p.temp = tt; if (Math.abs(nn) >= 4) p.tint = nn;
    const id = Math.abs(wb.t) > 9 ? (wb.t > 0 ? 'castBlue' : 'castYellow') : (wb.n > 0 ? 'castGreen' : 'castMagenta');
    /* a cool cast is nearly always a fault; a mild warm one is often the mood, so it is offered but left off */
    if (Object.keys(p).length) fixes.push({ id, p, on: id === 'castBlue' ? wb.t > 12 : id !== 'castYellow' && Math.abs(wb.n) > 16 });
  }
  if (an.sat < 0.2 && an.hues.chroma > 0.05) fixes.push({ id: 'richer', p: { vibrance: Math.round(clamp((0.3 - an.sat) * 200, 10, 28)) }, on: true });
  else if (an.sat > 0.62) fixes.push({ id: 'calmer', p: { saturation: -10 }, on: true });
  const hz = an.horizon;
  if (hz.found && Math.abs(hz.deg) >= 0.4) fixes.push({ id: 'level', angle: clamp(Math.round(-hz.deg * 10) / 10, -15, 15), weak: hz.span < 0.7, on: Math.abs(hz.deg) <= 5 && hz.span >= 0.7 }); // only a line right across the frame is trusted
  const h = an.hues;
  const why = sunset ? 'sunset' : h.aqua > 0.45 ? (h.warm > 0.12 ? 'duo' : 'aqua') : h.green > 0.4 ? 'green' : h.chroma < 0.05 ? 'mono' : 'mixed';
  const look = { sunset: 'golden', duo: 'tealorange', aqua: 'clear', green: 'jungle', mono: 'bw', mixed: 'film' }[why];
  return { fixes, look, stats: an, m: { tone: t, wbEst: wb, sat: an.sat, clipHi: an.clipHi, hues: h, pal: an.pal, horizon: hz, sunset, why } };
}
function applyDefaults(ph) {
  ph.adjust = { ...DEF }; ph.look = 'none'; ph.lookAmt = LOOK_AMT; ph.crop = { ...FULL }; ph.aspect = 'free'; ph.angle = 0; ph.fix = {}; ph.subj = null;
  resize(ph); // nothing is corrected until the user asks
}
/* re-measure the tone fixes for the switches that are on now (Tonal range depends on Exposure, Highlights and Shadows on both) */
function resize(ph) {
  const b = makeBase(ph.base.stats, { exp: !!(ph.fix.brighten || ph.fix.darken), lev: !!ph.fix.haze });
  ph.base.fixes = b.fixes; ph.base.m = b.m;
}
/* recommended and not yet applied; a straighten angle set by hand counts as handled */
const needsFix = (ph, f) => f.on && !fixOn(ph, f) && !(f.id === 'level' && ph.angle !== 0);
/* switch on every recommended fix, or switch every fix off */
function setFixes(ph, on) {
  if (!on) { for (const f of ph.base.fixes) if (f.id === 'level') { if (ph.angle === f.angle) ph.angle = 0; } else ph.fix[f.id] = false; ph.fix = {}; resize(ph); return; }
  for (let pass = 0; pass < 3; pass++) { // a later fix can appear once an earlier one is on
    for (const f of ph.base.fixes) if (needsFix(ph, f)) { if (f.id === 'level') ph.angle = f.angle; else ph.fix[f.id] = true; }
    resize(ph);
  }
}
/* measure once, on the untouched photo, so later straightening or cropping does not shift the advice */
function initPhotoFrom(ph, an) {
  ph.angle = 0; ph.subj = null;
  ph.base = makeBase(an, { exp: false, lev: false });
  applyDefaults(ph);
  ph.an = an; ph.anKey = anKeyOf(ph);
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function zipStore(files) { /* [{name, bytes}] → Blob, stored without compression (JPEG is already compressed) */
  const enc = new TextEncoder(), parts = [], central = [], now = new Date(); let off = 0;
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const f of files) {
    const nm = enc.encode(f.name), crc = crc32(f.bytes), n = f.bytes.length;
    const lh = new DataView(new ArrayBuffer(30)); lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
    lh.setUint16(10, time, true); lh.setUint16(12, date, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, n, true); lh.setUint32(22, n, true); lh.setUint16(26, nm.length, true);
    parts.push(lh, nm, f.bytes);
    const ch = new DataView(new ArrayBuffer(46)); ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint16(12, time, true); ch.setUint16(14, date, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, n, true); ch.setUint32(24, n, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
    central.push(ch, nm); off += 30 + nm.length + n;
  }
  let cs = 0; for (const c of central) cs += c.byteLength;
  const end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cs, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}

function setMaxPx(v) { maxPx = v; }
module.exports = { clamp, signed, setMaxPx, CRC, DEF, FULL, GROUPS, LIN, LOOKS, LOOK_AMT, OVERLAYS, PHONE_PX, RATIOS, anKeyOf, analyzePixels, applyDefaults, band, blurLuma, boxBlur, buildLUTs, crc32, cropFor, detectHorizon, finalParams, fixOn, fmtParam, frameDims, growBox, hueRgb, initPhotoFrom, integral, isSplit, layers, makeBase, needsFix, outSize, percentile, process, ratioN, resize, rsum, scoreCrop, setFixes, suggestCrops, suggestTone, tintSum, toSrgb, toneCurve, wbGains, zipStore };
