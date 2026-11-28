import { useCallback, useSyncExternalStore } from 'react'
import type { AspectKey, CropKey, OverlayKey, PhotoState, Rect } from '@/engine'
import type { Lang } from '@/i18n'

/* A photo owns its canvases and is changed in place, as in the original page; components re-render on bump(). */
export interface Photo extends PhotoState {
  name: string
  file: File | null
  sample: boolean
  proxy: HTMLCanvasElement | null
  thumb: HTMLCanvasElement
  thumb0: HTMLCanvasElement | null
  busy: boolean
}

export type Tab = 'diag' | 'color' | 'crop'
export interface CropTile { key: 'full' | CropKey; aspect: AspectKey; rect: Rect; canvas: HTMLCanvasElement; selected: boolean }
export type MeterKey = 'mt.all' | 'mt.subject' | 'mt.keep' | 'mt.clean' | 'mt.horizon'
export interface MeterRow { key: MeterKey; value: number | null }
export interface Saving { which: 'one' | 'all'; p: number; i: number; n: number }

export interface AppState {
  photos: Photo[]
  cur: number
  tab: Tab
  compare: boolean
  overlay: OverlayKey
  spiral: number
  lang: Lang
  dark: boolean
  themeChoice: 'dark' | 'light' | null
  saving: Saving | null
  canZip: boolean
  empty: boolean
  /* Share of pixels clipped at each end of the histogram; null until something has been drawn. */
  clip: { hi: number; lo: number } | null
  crops: CropTile[]
  meters: MeterRow[]
  /* The saved picture shown for a long-press, with its file name as the picture's text. */
  sheet: { url: string; name: string } | null
  /* Split toning stays unfolded once opened, also across tabs. */
  splitOpen: boolean
}

export const state: AppState = {
  photos: [], cur: -1, tab: 'diag', compare: false, overlay: 'thirds', spiral: 0,
  lang: 'en', dark: false, themeChoice: null, saving: null, canZip: false, empty: false,
  clip: null, crops: [], meters: [], sheet: null, splitOpen: false,
}

export const cur = (): Photo | undefined => state.photos[state.cur]

/* A drag bumps many times a second and changes little, so its bumps say what moved. A component that passes
   topics to useApp() hears those topics and every bump without one; a component that passes none hears them all. */
export type Topic = 'crop' | 'adjust' | 'clip'
/* for a component that shows nothing a drag changes */
export const SHELL: readonly Topic[] = []

let version = 0
const listeners = new Map<() => void, readonly Topic[] | undefined>()
export function subscribe(fn: () => void, only?: readonly Topic[]): () => void {
  listeners.set(fn, only)
  return () => { listeners.delete(fn) }
}
export const snapshot = (): number => version
export function bump(topic?: Topic): void {
  version++
  for (const [fn, only] of listeners) if (!topic || !only || only.includes(topic)) fn()
}

/* `only` must keep its identity between renders: pass a constant */
export function useApp(only?: readonly Topic[]): AppState {
  const sub = useCallback((fn: () => void) => subscribe(fn, only), [only])
  useSyncExternalStore(sub, snapshot, snapshot)
  return state
}

export const prefs = {
  get(k: string): string | null { try { return localStorage.getItem(k) } catch { return null } },
  set(k: string, v: string): void { try { localStorage.setItem(k, v) } catch { /* private mode */ } },
}
