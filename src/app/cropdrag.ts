import { clamp, frameDims, outSize, ratioN } from '@/engine'
import type { Box, Point, Rect } from '@/engine'
import { tr } from '@/i18n'
import type { Lang } from '@/i18n'
import { dpr } from './canvas'
import { cropChanged, cropPx, curAn, getDest, paint, refreshPanels, render, renderMeters } from './renderer'
import { say } from './notify'
import { bump, cur, state } from './store'
import type { Photo } from './store'

/* Which part of the crop box a point is on: an edge or corner (hx, hy), the middle (move), or nothing. */
export interface Hit { hx: -1 | 0 | 1; hy: -1 | 0 | 1; move?: boolean; tapOnly?: boolean }
export interface Drag extends Hit {
  id: number
  start: Rect
  nx0: number; ny0: number
  px0: number; py0: number
  moved: boolean
  /* Where inside the grabbed edge the pointer went down, so the edge does not jump to the pointer. */
  ox: number; oy: number
}

export const MIN_CROP = 0.06

/* r is the crop box in canvas pixels, t the tolerance around its edges */
export function cropHit(r: Rect, px: number, py: number, t: number): Hit | null {
  const ix = Math.min(t, r.w / 4), iy = Math.min(t, r.h / 4) // keep a middle that always means "move"
  if (px < r.x - t || px > r.x + r.w + t || py < r.y - t || py > r.y + r.h + t) return null
  const hx = px < r.x + ix ? -1 : px > r.x + r.w - ix ? 1 : 0, hy = py < r.y + iy ? -1 : py > r.y + r.h - iy ? 1 : 0
  return hx || hy ? { hx, hy } : { hx: 0, hy: 0, move: true }
}

export function cursorFor(h: Hit | null): string {
  return !h ? 'default' : h.move ? 'move' : h.hx && h.hy ? (h.hx === h.hy ? 'nwse-resize' : 'nesw-resize') : h.hx ? 'ew-resize' : 'ns-resize'
}

/* nx, ny: the pointer in frame units (0..1 across the photo as shown) */
export function startDrag(hit: Hit, id: number, c: Rect, nx: number, ny: number, px: number, py: number): Drag {
  return {
    ...hit, id, start: { ...c }, nx0: nx, ny0: ny, px0: px, py0: py, moved: false,
    ox: hit.hx < 0 ? nx - c.x : hit.hx > 0 ? nx - c.x - c.w : 0, oy: hit.hy < 0 ? ny - c.y : hit.hy > 0 ? ny - c.y - c.h : 0,
  }
}

/* The crop for a drag that is now at (px, py) in frame units. rN is the locked shape in frame units, null when free. */
export function dragCrop(d: Drag, px: number, py: number, rN: number | null): Rect {
  const c0 = d.start, MIN = MIN_CROP
  const nx = px - d.ox, ny = py - d.oy
  let x0 = c0.x, y0 = c0.y, x1 = c0.x + c0.w, y1 = c0.y + c0.h
  if (d.move) { x0 = clamp(c0.x + nx - d.nx0, 0, 1 - c0.w); y0 = clamp(c0.y + ny - d.ny0, 0, 1 - c0.h); x1 = x0 + c0.w; y1 = y0 + c0.h }
  else {
    const hx = d.hx, hy = d.hy
    if (!rN) {
      if (hx < 0) x0 = clamp(nx, 0, Math.max(0, x1 - MIN))
      if (hx > 0) x1 = clamp(nx, Math.min(1, x0 + MIN), 1)
      if (hy < 0) y0 = clamp(ny, 0, Math.max(0, y1 - MIN))
      if (hy > 0) y1 = clamp(ny, Math.min(1, y0 + MIN), 1)
    } else {
      /* locked shape: work in width; both sides must stay inside the frame and above the minimum */
      const minW = MIN * Math.max(1, rN)
      const ax = hx < 0 ? x1 : x0, ay = hy < 0 ? y1 : y0, cxm = (x0 + x1) / 2, cym = (y0 + y1) / 2
      let w: number, maxW: number
      if (hx && hy) { w = Math.max(Math.abs(nx - ax), Math.abs(ny - ay) * rN); maxW = Math.min(hx < 0 ? ax : 1 - ax, (hy < 0 ? ay : 1 - ay) * rN) }
      else if (hx) { w = Math.abs(nx - ax); maxW = Math.min(hx < 0 ? ax : 1 - ax, rN) }
      else { w = Math.abs(ny - ay) * rN; maxW = Math.min((hy < 0 ? ay : 1 - ay) * rN, 1) }
      w = clamp(w, Math.min(minW, maxW), maxW)
      const h = w / rN
      if (hx) { x0 = hx < 0 ? ax - w : ax } else x0 = clamp(cxm - w / 2, 0, 1 - w) // slides off a side it touches
      if (hy) { y0 = hy < 0 ? ay - h : ay } else y0 = clamp(cym - h / 2, 0, 1 - h)
      x1 = x0 + w; y1 = y0 + h
    }
  }
  const w = clamp(x1 - x0, 0.01, 1), h = clamp(y1 - y0, 0.01, 1)
  return { x: clamp(x0, 0, 1 - w), y: clamp(y0, 0, 1 - h), w, h }
}

/* a press that never moved marks the subject there; on the marked subject it un-marks it */
export function tapSubject(marked: Box | null, nx: number, ny: number): Point | null {
  return marked && nx >= marked.x0 && nx <= marked.x1 && ny >= marked.y0 && ny <= marked.y1 ? null : { x: nx, y: ny }
}

export const KEY_STEP = 0.01

/* Arrow keys: move by (dx, dy) steps, or with resize grow (+) or shrink (-) from the top left corner. A locked shape keeps its shape. */
export function nudgeCrop(c: Rect, dx: number, dy: number, resize: boolean, rN: number | null, step = KEY_STEP): Rect {
  if (!resize) return { x: clamp(c.x + dx * step, 0, 1 - c.w), y: clamp(c.y + dy * step, 0, 1 - c.h), w: c.w, h: c.h }
  let w = c.w, h = c.h
  if (!rN) {
    w = clamp(c.w + dx * step, Math.min(MIN_CROP, c.w), 1)
    h = clamp(c.h + dy * step, Math.min(MIN_CROP, c.h), 1)
  } else {
    const maxW = Math.min(1, rN), minW = Math.min(MIN_CROP * Math.max(1, rN), maxW)
    w = clamp(c.w + (dx + dy * rN) * step, Math.min(minW, c.w), maxW)
    h = w / rN
  }
  return { x: clamp(c.x, 0, 1 - w), y: clamp(c.y, 0, 1 - h), w, h }
}

/* The crop in words, for a screen reader after a key moved it: the size that will be saved and where its top left
   corner is, in pixels of the straightened photo. */
export function cropWords(ph: Pick<Photo, 'w' | 'h' | 'angle' | 'crop'>, lang: Lang): string {
  const [w, h] = outSize(ph.w, ph.h, ph.angle, ph.crop), { fw, fh } = frameDims(ph.w, ph.h, ph.angle)
  return tr(lang, 'say.crop', { w, h, x: Math.round(ph.crop.x * fw), y: Math.round(ph.crop.y * fh) })
}

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

/* Pointer and keyboard handling for the crop box on the stage canvas. Active only in the Crop tab. */
export function attachCropDrag(view: HTMLCanvasElement): () => void {
  let drag: Drag | null = null
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  const evPos = (e: PointerEvent): [number, number] => {
    const b = view.getBoundingClientRect()
    return [(e.clientX - b.left) * view.width / b.width, (e.clientY - b.top) * view.height / b.height]
  }
  const hitAt = (px: number, py: number): Hit | null => {
    const ph = cur()
    return ph ? cropHit(cropPx(ph), px, py, (coarse ? 24 : 12) * dpr()) : null
  }
  const active = (): boolean => state.tab === 'crop' && !!cur()

  const down = (e: PointerEvent): void => {
    const ph = cur()
    if (state.tab !== 'crop' || !ph || drag) return
    const [px, py] = evPos(e), dest = getDest(), nx = (px - dest.x) / dest.w, ny = (py - dest.y) / dest.h
    const hit = hitAt(px, py)
    if ((nx < 0 || nx > 1 || ny < 0 || ny > 1) && !hit) return
    drag = startDrag(hit || { hx: 0, hy: 0, tapOnly: true }, e.pointerId, ph.crop, nx, ny, px, py)
    try { view.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ }
    e.preventDefault()
    view.focus({ preventScroll: true }) // preventDefault also stops the press from focusing the canvas
  }
  const move = (e: PointerEvent): void => {
    const ph = cur()
    if (state.tab !== 'crop' || !ph) { drag = null; return }
    const [px, py] = evPos(e)
    if (!drag) { view.style.cursor = cursorFor(hitAt(px, py)); return }
    if (e.pointerId !== drag.id) return
    if (!drag.moved && Math.hypot(px - drag.px0, py - drag.py0) < 6 * dpr()) return
    drag.moved = true
    if (drag.tapOnly) return
    const dest = getDest()
    ph.crop = dragCrop(drag, (px - dest.x) / dest.w, (py - dest.y) / dest.h, ratioN(ph))
    paint(); renderMeters(); bump('crop')
  }
  const end = (e: PointerEvent): void => {
    if (!drag || e.pointerId !== drag.id) return
    const d = drag, ph = cur()
    drag = null
    if (!active() || !ph) return
    if (e.type === 'pointerup' && !d.moved && d.nx0 >= 0 && d.nx0 <= 1 && d.ny0 >= 0 && d.ny0 <= 1) {
      ph.subj = tapSubject(ph.subj ? curAn(ph)?.subject.box ?? null : null, d.nx0, d.ny0)
      render(false)
      return
    }
    refreshPanels()
  }
  const key = (e: KeyboardEvent): void => {
    const ph = cur(), a = ARROWS[e.key]
    if (state.tab !== 'crop' || !ph || !a || e.altKey || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    ph.crop = nudgeCrop(ph.crop, a[0], a[1], e.shiftKey, ratioN(ph))
    cropChanged()
    say(cropWords(ph, state.lang))
  }
  view.addEventListener('pointerdown', down)
  view.addEventListener('pointermove', move)
  view.addEventListener('pointerup', end)
  view.addEventListener('pointercancel', end)
  view.addEventListener('lostpointercapture', end)
  view.addEventListener('keydown', key)
  return () => {
    view.removeEventListener('pointerdown', down)
    view.removeEventListener('pointermove', move)
    view.removeEventListener('pointerup', end)
    view.removeEventListener('pointercancel', end)
    view.removeEventListener('lostpointercapture', end)
    view.removeEventListener('keydown', key)
  }
}
