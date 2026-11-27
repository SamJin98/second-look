import type { AspectKey, Look, OverlayKey, ParamKey, Params, Rect, SliderGroup } from './types'
import { signed } from './util'

export const DEF: Params = {
  exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0, temp: 0, tint: 0,
  vibrance: 0, saturation: 0, aquaSat: 0, aquaHue: 0, aquaLum: 0, greenSat: 0, warmSat: 0,
  clarity: 0, fade: 0, vignette: 0, shHue: 210, shAmt: 0, hiHue: 40, hiAmt: 0,
}

export const fmtParam = (k: ParamKey, v: number): string =>
  k === 'exposure' ? signed(v / 50, 2) + ' EV' : k === 'shHue' || k === 'hiHue' ? Math.round(v) + '°' : signed(v)

/* a slider without min / max runs from -100 to 100 */
export const GROUPS: SliderGroup[] = [
  {
    title: 'g.light',
    items: [{ key: 'exposure' }, { key: 'contrast' }, { key: 'highlights' }, { key: 'shadows' }, { key: 'whites' }, { key: 'blacks' }],
  },
  {
    title: 'g.color',
    items: [{ key: 'temp', track: 't-temp' }, { key: 'tint', track: 't-tint' }, { key: 'vibrance' }, { key: 'saturation' }],
  },
  { title: 'g.blues', items: [{ key: 'aquaSat' }, { key: 'aquaHue', track: 't-aqua' }, { key: 'aquaLum' }] },
  { title: 'g.sat', items: [{ key: 'greenSat' }, { key: 'warmSat' }] },
  { title: 'g.texture', items: [{ key: 'clarity' }, { key: 'fade', min: 0, max: 100 }, { key: 'vignette', min: 0, max: 100 }] },
  {
    title: 'g.split',
    fold: true,
    items: [
      { key: 'shHue', track: 't-hue', min: 0, max: 360 },
      { key: 'shAmt', min: 0, max: 100 },
      { key: 'hiHue', track: 't-hue', min: 0, max: 360 },
      { key: 'hiAmt', min: 0, max: 100 },
    ],
  },
]

export const LOOKS: Look[] = [
  { id: 'none', p: {} },
  { id: 'clear', p: { contrast: 14, whites: 8, blacks: -8, highlights: -12, vibrance: 28, aquaSat: 22, aquaHue: 18, clarity: 22 } },
  { id: 'tealorange', p: { contrast: 12, aquaHue: 40, aquaSat: 10, warmSat: 24, greenSat: -20, vibrance: 10, shHue: 190, shAmt: 24, hiHue: 38, hiAmt: 22 } },
  { id: 'golden', p: { temp: 22, tint: 6, highlights: -22, shadows: 14, warmSat: 24, vibrance: 12, hiHue: 42, hiAmt: 26, shHue: 260, shAmt: 8, fade: 10, vignette: 18 } },
  { id: 'deepblue', p: { temp: -8, contrast: 20, aquaLum: -34, aquaSat: 26, blacks: -10, clarity: 18, vignette: 14, vibrance: 8 } },
  { id: 'film', p: { contrast: -8, fade: 40, saturation: -12, vibrance: 10, highlights: -18, shadows: 12, temp: 8, greenSat: -18, aquaHue: 20, shHue: 160, shAmt: 12, hiHue: 45, hiAmt: 16, vignette: 10 } },
  { id: 'airy', p: { exposure: 14, contrast: -16, shadows: 26, highlights: -10, saturation: -14, vibrance: 6, temp: -6, fade: 22, aquaHue: 14, aquaLum: 8 } },
  { id: 'jungle', p: { contrast: 14, greenSat: 14, aquaSat: -6, temp: 6, blacks: -10, shadows: 8, clarity: 20, shHue: 150, shAmt: 10, vignette: 20, vibrance: 10 } },
  { id: 'bw', p: { saturation: -100, contrast: 24, clarity: 20, blacks: -8, fade: 6 } },
]

export const LOOK_AMT = 70

/* crop shapes: null = free, 0 = same as the photo, otherwise width / height */
export const RATIOS: Record<AspectKey, number | null> = {
  free: null, orig: 0, '1:1': 1, '4:5': 4 / 5, '3:4': 3 / 4, '3:2': 3 / 2, '16:9': 16 / 9, '9:16': 9 / 16,
}

export const OVERLAYS: OverlayKey[] = ['none', 'thirds', 'phi', 'diag', 'spiral', 'center']

export const FULL: Rect = { x: 0, y: 0, w: 1, h: 1 }

export const isSplit = (k: string): boolean => /^(sh|hi)(Hue|Amt)$/.test(k)
