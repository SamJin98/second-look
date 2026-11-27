export type ParamKey =
  | 'exposure' | 'contrast' | 'highlights' | 'shadows' | 'whites' | 'blacks'
  | 'temp' | 'tint' | 'vibrance' | 'saturation'
  | 'aquaSat' | 'aquaHue' | 'aquaLum' | 'greenSat' | 'warmSat'
  | 'clarity' | 'fade' | 'vignette'
  | 'shHue' | 'shAmt' | 'hiHue' | 'hiAmt'

export type Params = Record<ParamKey, number>

/** What the pixel loop receives: the summed sliders plus every tint layer as [hue, amount]. */
export interface RenderParams extends Params {
  shT: [number, number][]
  hiT: [number, number][]
}

export type LookId = 'none' | 'clear' | 'tealorange' | 'golden' | 'deepblue' | 'film' | 'airy' | 'jungle' | 'bw'
export interface Look { id: LookId; p: Partial<Params> }

export type AspectKey = 'free' | 'orig' | '1:1' | '4:5' | '3:4' | '3:2' | '16:9' | '9:16'
export type OverlayKey = 'none' | 'thirds' | 'phi' | 'diag' | 'spiral' | 'center'

/** Normalized to the frame: the largest same-aspect rectangle inside the rotated photo. */
export interface Rect { x: number; y: number; w: number; h: number }
export interface Box { x0: number; y0: number; x1: number; y1: number }
export interface Point { x: number; y: number }

export interface SliderItem { key: ParamKey; track?: 't-temp' | 't-tint' | 't-hue' | 't-aqua'; min?: number; max?: number }
export interface SliderGroup { title: string; fold?: boolean; items: SliderItem[] }

export interface LUTs { r: Float32Array; g: Float32Array; b: Float32Array }
export interface BlurMap { w: number; h: number; d: Float32Array }

export type FixId =
  | 'brighten' | 'darken' | 'haze' | 'highlights' | 'shadows'
  | 'castBlue' | 'castYellow' | 'castGreen' | 'castMagenta'
  | 'richer' | 'calmer' | 'level'

export interface Fix {
  id: FixId
  /** Recommended, so part of "Fix all". */
  on: boolean
  p?: Partial<Params>
  /** Only for `level`. */
  angle?: number
  weak?: boolean
}

/** Which earlier links of the tone chain are switched on. */
export interface ToneState { exp: boolean; lev: boolean }

export interface Tone {
  med: number
  night: boolean
  backlit: boolean
  dusk: boolean
  lo: number
  hi: number
  fracHi: number
  fracLo: number
  exposure?: number
  optional?: boolean
  whites?: number
  blacks?: number
  highlights?: number
  shadows?: number
  contrast?: number
}

export interface Percentiles { pMx: number; p005: number; p10: number; p50: number; p90: number; p95: number; p995: number }
export interface Hues { aqua: number; green: number; warm: number; chroma: number }
export interface Swatch { share: number; rgb: [number, number, number] }
export interface Horizon { found: boolean; deg?: number; pos?: number; conf?: number; span?: number }
export interface Subject { x: number; y: number; strong: boolean; box: Box | null }
export interface Saliency { w: number; h: number; I: Float64Array; tot: number }
/** The shapes that are suggested on their own. */
export type CropKey = 'tight' | '4:5' | '1:1' | '16:9' | '9:16'
/** A shape cropFor can build: the photo's own shape made smaller, or any fixed ratio. */
export type CropShape = 'tight' | Exclude<AspectKey, 'free' | 'orig'>
export interface CropSuggestion { key: CropKey; aspect: AspectKey; rect: Rect }

export interface Analysis {
  hist: Float64Array
  n: number
  p: Percentiles
  clipHi: number
  sat: number
  hues: Hues
  wbEst: { t: number; n: number } | null
  pal: Swatch[]
  horizon: Horizon
  subject: Subject
  sal: Saliency
  crops: CropSuggestion[]
}

/** The part of the analysis the crop rules read. */
export type CropInput = Pick<Analysis, 'sal' | 'subject' | 'horizon'>

export type LookReason = 'sunset' | 'duo' | 'aqua' | 'green' | 'mono' | 'mixed'
export interface Measures {
  tone: Tone
  wbEst: { t: number; n: number } | null
  sat: number
  clipHi: number
  hues: Hues
  pal: Swatch[]
  horizon: Horizon
  sunset: boolean
  why: LookReason
}

export interface Base { fixes: Fix[]; look: LookId; stats: Analysis; m: Measures }

/** Everything about a photo that the rules read or write. The app's photo object extends this. */
export interface PhotoState {
  id: number
  w: number
  h: number
  angle: number
  crop: Rect
  aspect: AspectKey
  subj: Point | null
  adjust: Params
  look: LookId
  lookAmt: number
  fix: Partial<Record<FixId, boolean>>
  base: Base | null
  /** The latest analysis, and the key (anKeyOf) of the frame it was measured on; it is current only while the keys match. */
  an: Analysis | null
  anKey: string
}

/** What the switched-on fixes and the chosen style add to each slider, plus the style's own tints as [hue, amount]. */
export interface Layers {
  add: Params
  shT: [number, number][]
  hiT: [number, number][]
}

export interface CropScore { score: number; comp: number; keep: number; clean: number; hz: number | null; hasSubj: boolean }
