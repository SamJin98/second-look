import { describe, expect, it } from 'vitest'
import { KEY_STEP, MIN_CROP, cropHit, cropWords, cursorFor, dragCrop, nudgeCrop, startDrag, tapSubject } from './cropdrag'
import type { Hit } from './cropdrag'

const box = { x: 100, y: 50, w: 400, h: 300 }
const near = (a: number, b: number): void => expect(a).toBeCloseTo(b, 10)
const inside = (r: { x: number; y: number; w: number; h: number }): void => {
  expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(0)
  expect(r.x + r.w).toBeLessThanOrEqual(1 + 1e-9); expect(r.y + r.h).toBeLessThanOrEqual(1 + 1e-9)
}

describe('cropHit', () => {
  it('names the corner, the edge or the middle', () => {
    expect(cropHit(box, 100, 50, 12)).toEqual({ hx: -1, hy: -1 })
    expect(cropHit(box, 500, 350, 12)).toEqual({ hx: 1, hy: 1 })
    expect(cropHit(box, 500, 50, 12)).toEqual({ hx: 1, hy: -1 })
    expect(cropHit(box, 300, 52, 12)).toEqual({ hx: 0, hy: -1 })
    expect(cropHit(box, 104, 200, 12)).toEqual({ hx: -1, hy: 0 })
    expect(cropHit(box, 300, 200, 12)).toEqual({ hx: 0, hy: 0, move: true })
  })
  it('reaches a tolerance outside the box and no further', () => {
    expect(cropHit(box, 90, 200, 12)).toEqual({ hx: -1, hy: 0 })
    expect(cropHit(box, 87, 200, 12)).toBeNull()
    expect(cropHit(box, 80, 200, 24)).toEqual({ hx: -1, hy: 0 })
    expect(cropHit(box, 300, 363, 12)).toBeNull()
  })
  it('keeps a middle that means move, however small the box', () => {
    const tiny = { x: 100, y: 100, w: 20, h: 20 }
    expect(cropHit(tiny, 110, 110, 24)).toEqual({ hx: 0, hy: 0, move: true })
    expect(cropHit(tiny, 103, 110, 24)).toEqual({ hx: -1, hy: 0 })
  })
  it('gives each part its cursor', () => {
    expect(cursorFor(null)).toBe('default')
    expect(cursorFor({ hx: 0, hy: 0, move: true })).toBe('move')
    expect(cursorFor({ hx: -1, hy: -1 })).toBe('nwse-resize')
    expect(cursorFor({ hx: 1, hy: 1 })).toBe('nwse-resize')
    expect(cursorFor({ hx: 1, hy: -1 })).toBe('nesw-resize')
    expect(cursorFor({ hx: 1, hy: 0 })).toBe('ew-resize')
    expect(cursorFor({ hx: 0, hy: -1 })).toBe('ns-resize')
  })
})

describe('dragCrop', () => {
  const c = { x: 0.2, y: 0.2, w: 0.5, h: 0.4 }
  const drag = (hit: Hit, nx: number, ny: number) => startDrag(hit, 1, c, nx, ny, 0, 0)

  it('moves the box by the pointer travel and stops at the frame', () => {
    const d = drag({ hx: 0, hy: 0, move: true }, 0.4, 0.4)
    const r = dragCrop(d, 0.5, 0.45, null)
    near(r.x, 0.3); near(r.y, 0.25); near(r.w, 0.5); near(r.h, 0.4)
    expect(dragCrop(d, 2, 2, null)).toEqual({ x: 0.5, y: 0.6, w: 0.5, h: 0.4 })
    expect(dragCrop(d, -2, -2, null)).toEqual({ x: 0, y: 0, w: 0.5, h: 0.4 })
  })
  it('keeps the grab offset, so an edge does not jump to the pointer', () => {
    const d = drag({ hx: 1, hy: 0 }, 0.71, 0.4) // 0.01 outside the right edge
    near(d.ox, 0.01)
    near(dragCrop(d, 0.71, 0.4, null).w, 0.5)
    near(dragCrop(d, 0.81, 0.4, null).w, 0.6)
  })
  it('resizes a free box edge by edge and never below the minimum', () => {
    const r = dragCrop(drag({ hx: -1, hy: -1 }, 0.2, 0.2), 0.1, 0.05, null)
    near(r.x, 0.1); near(r.y, 0.05); near(r.w, 0.6); near(r.h, 0.55)
    const s = dragCrop(drag({ hx: -1, hy: -1 }, 0.2, 0.2), 0.9, 0.9, null)
    near(s.w, MIN_CROP); near(s.h, MIN_CROP); near(s.x + s.w, 0.7); near(s.y + s.h, 0.6)
    const e = dragCrop(drag({ hx: 1, hy: 1 }, 0.7, 0.6), 5, 5, null)
    near(e.x + e.w, 1); near(e.y + e.h, 1)
  })
  it('keeps a locked shape from a corner, anchored at the opposite corner', () => {
    const rN = 1.25, d = drag({ hx: 1, hy: 1 }, 0.7, 0.6)
    for (const [nx, ny] of [[0.8, 0.6], [0.5, 0.9], [3, 3], [0.21, 0.21]]) {
      const r = dragCrop(d, nx, ny, rN)
      near(r.w / r.h, rN); near(r.x, 0.2); near(r.y, 0.2); inside(r)
      expect(r.w).toBeGreaterThanOrEqual(MIN_CROP * rN - 1e-9)
    }
  })
  it('keeps a locked shape from an edge, growing about the middle of the other axis', () => {
    const rN = 1.25, d = drag({ hx: 1, hy: 0 }, 0.7, 0.4), r = dragCrop(d, 0.8, 0.4, rN)
    near(r.w, 0.6); near(r.h, 0.48); near(r.x, 0.2); near(r.y + r.h / 2, 0.4); inside(r)
    const top = dragCrop(startDrag({ hx: 1, hy: 0 }, 1, { x: 0, y: 0, w: 0.5, h: 0.4 }, 0.5, 0.2, 0, 0), 0.9, 0.2, rN)
    near(top.y, 0); near(top.w / top.h, rN); inside(top) // slides off the side it touches
  })
  it('never leaves the frame, whatever the pointer does', () => {
    let s = 7
    const rnd = (): number => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
    const hits: Hit[] = [{ hx: 0, hy: 0, move: true }, { hx: -1, hy: -1 }, { hx: 1, hy: -1 }, { hx: -1, hy: 1 }, { hx: 1, hy: 1 }, { hx: -1, hy: 0 }, { hx: 1, hy: 0 }, { hx: 0, hy: -1 }, { hx: 0, hy: 1 }]
    for (let i = 0; i < 2000; i++) {
      const w = 0.1 + rnd() * 0.6, h = 0.1 + rnd() * 0.6, start = { x: rnd() * (1 - w), y: rnd() * (1 - h), w, h }
      const free = rnd() < 0.4, rN = free ? null : w / h
      const d = startDrag(hits[i % hits.length], 1, start, start.x + rnd() * w, start.y + rnd() * h, 0, 0)
      const r = dragCrop(d, rnd() * 3 - 1, rnd() * 3 - 1, rN)
      inside(r)
      expect(r.w).toBeGreaterThan(0); expect(r.h).toBeGreaterThan(0)
      if (rN && !d.move) near(r.w / r.h, rN)
      if (d.move) { near(r.w, w); near(r.h, h) }
    }
  })
})

describe('tapSubject', () => {
  it('marks the tapped point, and un-marks a tap on the marked subject', () => {
    expect(tapSubject(null, 0.3, 0.4)).toEqual({ x: 0.3, y: 0.4 })
    const marked = { x0: 0.2, y0: 0.3, x1: 0.5, y1: 0.6 }
    expect(tapSubject(marked, 0.3, 0.4)).toBeNull()
    expect(tapSubject(marked, 0.7, 0.4)).toEqual({ x: 0.7, y: 0.4 })
  })
})

describe('nudgeCrop: the keyboard path', () => {
  const c = { x: 0.2, y: 0.2, w: 0.5, h: 0.4 }
  it('arrow keys move the box one step and stop at the frame', () => {
    near(nudgeCrop(c, 1, 0, false, null).x, 0.2 + KEY_STEP)
    near(nudgeCrop(c, 0, -1, false, null).y, 0.2 - KEY_STEP)
    expect(nudgeCrop({ ...c, x: 0.5 }, 1, 0, false, null).x).toBe(0.5)
    expect(nudgeCrop({ ...c, y: 0 }, 0, -1, false, null).y).toBe(0)
    expect(nudgeCrop(c, 1, 0, false, 1.25)).toMatchObject({ w: 0.5, h: 0.4 })
  })
  it('Shift with an arrow resizes a free box on that axis only', () => {
    const wider = nudgeCrop(c, 1, 0, true, null), shorter = nudgeCrop(c, 0, -1, true, null)
    near(wider.w, 0.5 + KEY_STEP); near(wider.h, 0.4); near(wider.x, 0.2)
    near(shorter.h, 0.4 - KEY_STEP); near(shorter.w, 0.5)
  })
  it('a box against the far edge grows the other way, up to the whole frame', () => {
    let r = { x: 0.5, y: 0, w: 0.5, h: 1 }
    for (let i = 0; i < 80; i++) r = nudgeCrop(r, 1, 0, true, null)
    near(r.x, 0); near(r.w, 1)
  })
  it('a locked shape keeps its shape, from the minimum to the largest that fits', () => {
    const rN = 0.75
    let r = { x: 0.25, y: 0, w: 0.75, h: 1 }
    r = nudgeCrop(r, -1, 0, true, rN); near(r.w / r.h, rN); near(r.w, 0.75 - KEY_STEP)
    for (let i = 0; i < 200; i++) r = nudgeCrop(r, 0, -1, true, rN)
    near(r.w / r.h, rN); near(r.w, MIN_CROP)
    for (let i = 0; i < 300; i++) r = nudgeCrop(r, 1, 0, true, rN)
    near(r.w, 0.75); near(r.h, 1); inside(r)
  })
})

describe('cropWords: what a screen reader hears after a key', () => {
  it('says the size that will be saved and where the crop starts, in both languages', () => {
    const ph = { w: 2048, h: 1536, angle: 0, crop: { x: 0.25, y: 0.1, w: 0.5, h: 0.75 } }
    expect(cropWords(ph, 'en')).toBe('Crop 1024 by 1152 pixels, at 512, 154')
    expect(cropWords(ph, 'zh')).toBe('裁剪 1024 × 1152 像素，位置 512，154')
  })
  it('counts in the pixels of the straightened photo', () => {
    const words = cropWords({ w: 2048, h: 1536, angle: 5, crop: { x: 0, y: 0, w: 1, h: 1 } }, 'en')
    const m = /^Crop (\d+) by (\d+) pixels, at 0, 0$/.exec(words)
    expect(m).not.toBeNull()
    expect(+m![1]).toBeLessThan(2048)
    expect(+m![1] / +m![2]).toBeCloseTo(2048 / 1536, 2)
  })
})
