import { FULL, analyzePixels, blurLuma, drawGeom, frameDims } from '@/engine'
import type { Analysis, BlurMap } from '@/engine'
import type { Photo } from './store'

export const mk = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  return c
}
export const ctx2d = (c: HTMLCanvasElement, read = false): CanvasRenderingContext2D =>
  c.getContext('2d', read ? { willReadFrequently: true } : undefined) as CanvasRenderingContext2D

/* yield to the browser without timer throttling in background tabs */
export const tick = (): Promise<void> => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0) })
export const dpr = (): number => Math.min(3, window.devicePixelRatio || 1)

export const TW = 172, TH = 128
export function cover(ctx: CanvasRenderingContext2D, from: HTMLCanvasElement): void {
  const sw = from.width, sh = from.height, s = Math.max(TW / sw, TH / sh)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(from, (TW - sw * s) / 2, (TH - sh * s) / 2, sw * s, sh * s)
}

/* low-res blurred luma used by clarity; the same map serves preview and full-size export */
export function makeBlur(canvas: HTMLCanvasElement): BlurMap {
  const s = 256 / Math.max(canvas.width, canvas.height)
  const w = Math.max(4, Math.round(canvas.width * s)), h = Math.max(4, Math.round(canvas.height * s))
  const x = ctx2d(mk(w, h), true)
  x.imageSmoothingQuality = 'high'; x.drawImage(canvas, 0, 0, w, h)
  const d = x.getImageData(0, 0, w, h).data, l = new Float32Array(w * h)
  for (let i = 0, j = 0; j < l.length; i += 4, j++) l[j] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]
  return blurLuma(l, w, h)
}

export function analyze(ph: Photo): Analysis {
  const src = ph.proxy as HTMLCanvasElement, { fw, fh } = frameDims(src.width, src.height, ph.angle)
  const sc = 320 / Math.max(fw, fh), W = Math.max(16, Math.round(fw * sc)), H = Math.max(16, Math.round(fh * sc))
  const cx = ctx2d(mk(W, H), true)
  drawGeom(cx, src, src.width, src.height, ph.angle, FULL, W, H)
  return analyzePixels(cx.getImageData(0, 0, W, H).data, W, H, ph)
}
