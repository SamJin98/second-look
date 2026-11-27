import { RATIOS } from './params'
import type { PhotoState, Rect } from './types'

/* The frame is the largest same-aspect rectangle inside the rotated image; crop is normalized to it. */
export function frameDims(iw: number, ih: number, angle: number): { fw: number; fh: number } {
  const a = Math.abs(angle) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a)
  const k = Math.min(iw / (iw * c + ih * s), ih / (iw * s + ih * c))
  return { fw: iw * k, fh: ih * k }
}

/* fills exactly outW × outH; the image is overscanned by a pixel so edges never come out transparent */
export function drawGeom(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  iw: number,
  ih: number,
  angle: number,
  rect: Rect,
  outW: number,
  outH: number,
): void {
  const { fw, fh } = frameDims(iw, ih, angle)
  ctx.save()
  ctx.imageSmoothingQuality = 'high'
  ctx.scale(outW / (rect.w * fw), outH / (rect.h * fh))
  ctx.translate(-rect.x * fw + fw / 2, -rect.y * fh + fh / 2)
  ctx.rotate(angle * Math.PI / 180)
  ctx.drawImage(img, -iw / 2 - 1, -ih / 2 - 1, iw + 2, ih + 2)
  ctx.restore()
}

/* Largest picture we try to save. Phones (iOS Safari above all) refuse canvases beyond about 16 megapixels;
   desktop browsers take far more, so there the photo is saved at full size. Lowered at run time if a canvas fails.
   This module never looks at the device: the app calls setMaxPx(PHONE_PX) at start-up on a coarse pointer. */
export const PHONE_PX = 16e6
let maxPx = 100e6
export function setMaxPx(v: number): void {
  maxPx = v
}
export function getMaxPx(): number {
  return maxPx
}

export function outSize(iw: number, ih: number, angle: number, crop: Rect): [number, number] {
  const { fw, fh } = frameDims(iw, ih, angle)
  const w = crop.w * fw, h = crop.h * fh, k = w * h > maxPx ? Math.sqrt(maxPx / (w * h)) : 1
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]
}

/* the photo's crop shape in frame units (width / height of the normalized rectangle); null = free */
export const ratioN = (ph: Pick<PhotoState, 'aspect' | 'w' | 'h'>): number | null => {
  const r = RATIOS[ph.aspect]
  return r == null ? null : r === 0 ? 1 : r * ph.h / ph.w
}
