/* Test-only: photos measured from synthetic frames, so the app layer can be tested without a canvas. */
import { DEF, LOOK_AMT, analyzePixels, initPhotoFrom } from '@/engine'
import type { Photo } from './store'

type RGB = [number, number, number]
export const W = 320, H = 214

function lcg(seed: number): () => number {
  let s = seed >>> 0
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}

export function frame(fn: (x: number, y: number) => RGB): Uint8ClampedArray {
  const d = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = fn(x, y), i = (y * W + x) * 4
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255
  }
  return d
}

export const SCENES = {
  /* dark, flat and too cool, with a tilted waterline and a small bright figure: plenty to fix */
  dullLake: () => {
    const rnd = lcg(11)
    return frame((x, y) => {
      const n = (rnd() - 0.5) * 8, line = 96 + (x - W / 2) * Math.tan(3 * Math.PI / 180)
      if (Math.hypot(x - 210, y - 150) < 13) return [150 + n, 120 + n, 70 + n]
      return y < line ? [58 + n, 74 + n, 104 + n + y * 0.1] : [22 + n, 44 + n, 66 + n]
    })
  },
  /* a bright, washed-out beach: fixes that are offered but not recommended */
  brightSand: () => {
    const rnd = lcg(12)
    return frame((x, y) => {
      const n = (rnd() - 0.5) * 10
      return y < 80 ? [226 + n, 234 + n, 252] : [238 + n, 226 + n, 196 + n - x * 0.05]
    })
  },
  /* warm and dim: a sunset keeps its warmth and gets only a small lift */
  sunset: () => {
    const rnd = lcg(14)
    return frame((_x, y) => { const n = (rnd() - 0.5) * 6, k = 1 - y / H; return [70 + 120 * k + n, 40 + 60 * k + n, 30 + 20 * k + n] })
  },
  /* a level horizon in good light with strong color */
  clearDay: () => {
    const rnd = lcg(15)
    return frame((x, y) => { const n = (rnd() - 0.5) * 6; return y < 100 ? [40 + n, 110 + n + y * 0.3, 235 - y * 0.2 + n] : [20 + n + x * 0.05, 150 + n, 40 + n] })
  },
  /* daylight shot dark and flat, like the sample: brightening it changes how far the ends must be stretched */
  dimHaze: () => {
    const rnd = lcg(17)
    return frame((x, y) => { const v = 35 + 100 * (x + y) / (W + H) + (rnd() - 0.5) * 6; return [v * 0.95, v, v * 1.06] })
  },
  gray: () => { const rnd = lcg(16); return frame((x, y) => { const v = 40 + (x + y) * 0.35 + (rnd() - 0.5) * 6; return [v, v, v] }) },
  noise: () => { const rnd = lcg(13); return frame(() => [rnd() * 255, rnd() * 255, rnd() * 255]) },
  black: () => frame(() => [0, 0, 0]),
} satisfies Record<string, () => Uint8ClampedArray>
export type SceneName = keyof typeof SCENES

let uid = 100
/* a photo as the app holds it after loading, minus the canvases */
export function fakePhoto(scene: SceneName, name = scene + '.jpg'): Photo {
  const ph = {
    id: ++uid, name, file: null, sample: false, w: 3000, h: 2006, proxy: null, thumb: null, thumb0: null, base: null, fix: {},
    adjust: { ...DEF }, look: 'none', lookAmt: LOOK_AMT, angle: 0, crop: { x: 0, y: 0, w: 1, h: 1 }, aspect: 'free', subj: null, an: null, anKey: '', busy: false,
  } as unknown as Photo
  initPhotoFrom(ph, analyzePixels(SCENES[scene](), W, H, ph))
  return ph
}
