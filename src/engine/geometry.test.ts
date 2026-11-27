import { createRequire } from 'node:module'
import { afterEach, describe, expect, it } from 'vitest'
import { PHONE_PX, drawGeom, frameDims, getMaxPx, outSize, ratioN, setMaxPx } from './geometry'
import { FULL } from './params'
import type { AspectKey, Rect } from './types'

interface Oracle {
  PHONE_PX: number
  setMaxPx(v: number): void
  frameDims(iw: number, ih: number, angle: number): { fw: number; fh: number }
  outSize(iw: number, ih: number, angle: number, crop: Rect): [number, number]
  ratioN(ph: { aspect: AspectKey; w: number; h: number }): number | null
}
const oracle: Oracle = createRequire(import.meta.url)('../../legacy/oracle.cjs')

function lcg(seed: number): () => number {
  let s = seed >>> 0
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}

const DESKTOP_PX = 100e6
function setBoth(v: number): void {
  setMaxPx(v)
  oracle.setMaxPx(v)
}
afterEach(() => setBoth(DESKTOP_PX))

const ANGLES = [0, -0, 0.25, -0.25, 1, -1, 5, -7.5, 12, -12, 30, 45, -45, 60, 89.999, 90, -90]

function randomRect(rnd: () => number): Rect {
  const w = 0.02 + rnd() * 0.98, h = 0.02 + rnd() * 0.98
  return { x: rnd() * (1 - w), y: rnd() * (1 - h), w, h }
}

describe('the save-size ceiling', () => {
  it('starts at the desktop value without looking at the device', () => {
    expect(PHONE_PX).toBe(16e6)
    expect(PHONE_PX).toBe(oracle.PHONE_PX)
    expect(getMaxPx()).toBe(100e6)
    /* 120 megapixels: the untouched module and a freshly loaded oracle shrink it to the same size */
    const req = createRequire(import.meta.url)
    delete req.cache[req.resolve('../../legacy/oracle.cjs')]
    const fresh: Oracle = req('../../legacy/oracle.cjs')
    expect(fresh).not.toBe(oracle)
    expect(outSize(12000, 10000, 0, FULL)).toEqual(fresh.outSize(12000, 10000, 0, FULL))
    const [w, h] = outSize(12000, 10000, 0, FULL)
    expect(w * h).toBeLessThan(12000 * 10000)
    expect(Math.abs(w * h - 100e6)).toBeLessThan(w + h)
  })

  it('setMaxPx / getMaxPx round-trip', () => {
    setMaxPx(PHONE_PX)
    expect(getMaxPx()).toBe(16e6)
    setMaxPx(1234)
    expect(getMaxPx()).toBe(1234)
    setMaxPx(DESKTOP_PX)
    expect(getMaxPx()).toBe(100e6)
  })
})

describe('frameDims', () => {
  it('is the whole image when not rotated', () => {
    expect(frameDims(4000, 3000, 0)).toEqual({ fw: 4000, fh: 3000 })
    expect(frameDims(1, 1, 0)).toEqual({ fw: 1, fh: 1 })
  })

  it('equals the oracle for fixed sizes and angles', () => {
    for (const [iw, ih] of [[4000, 3000], [3000, 4000], [2000, 2000], [3840, 2160], [1, 1], [1, 5000], [12000, 9000], [17, 3]]) {
      for (const a of ANGLES) {
        const mine = frameDims(iw, ih, a), ref = oracle.frameDims(iw, ih, a)
        expect(Object.is(mine.fw, ref.fw) && Object.is(mine.fh, ref.fh), `${iw}x${ih} @ ${a}`).toBe(true)
      }
    }
  })

  it('equals the oracle for 20000 random sizes and angles, keeps the shape and stays inside the image', () => {
    const rnd = lcg(0x5eed01)
    const bad: string[] = []
    for (let i = 0; i < 20000; i++) {
      const iw = 1 + Math.floor(rnd() * 12000), ih = 1 + Math.floor(rnd() * 12000)
      const a = i % 7 === 0 ? (rnd() - 0.5) * 180 : (rnd() - 0.5) * 90
      const mine = frameDims(iw, ih, a), ref = oracle.frameDims(iw, ih, a)
      if (!Object.is(mine.fw, ref.fw) || !Object.is(mine.fh, ref.fh)) bad.push(`parity ${iw}x${ih} @ ${a}`)
      if (Math.abs(mine.fw / mine.fh - iw / ih) > 1e-9 * (iw / ih)) bad.push(`shape ${iw}x${ih} @ ${a}`)
      if (!(mine.fw > 0 && mine.fw <= iw * (1 + 1e-12) && mine.fh > 0 && mine.fh <= ih * (1 + 1e-12))) bad.push(`inside ${iw}x${ih} @ ${a}`)
      const neg = frameDims(iw, ih, -a)
      if (neg.fw !== mine.fw || neg.fh !== mine.fh) bad.push(`sign ${iw}x${ih} @ ${a}`)
    }
    expect(bad.slice(0, 5)).toEqual([])
  })
})

describe('outSize', () => {
  it('returns the frame itself below the ceiling', () => {
    expect(outSize(4000, 3000, 0, FULL)).toEqual([4000, 3000])
    expect(outSize(4000, 3000, 0, { x: 0.25, y: 0.25, w: 0.5, h: 0.5 })).toEqual([2000, 1500])
  })

  it('never returns less than one pixel', () => {
    expect(outSize(1, 1, 0, FULL)).toEqual([1, 1])
    expect(outSize(10, 10, 0, { x: 0, y: 0, w: 0.001, h: 0.001 })).toEqual([1, 1])
    expect(outSize(10, 10, 0, { x: 0, y: 0, w: 0.001, h: 0.001 })).toEqual(oracle.outSize(10, 10, 0, { x: 0, y: 0, w: 0.001, h: 0.001 }))
    expect(outSize(3, 5000, 37, { x: 0.4, y: 0.4, w: 0.1, h: 0.1 })).toEqual(oracle.outSize(3, 5000, 37, { x: 0.4, y: 0.4, w: 0.1, h: 0.1 }))
  })

  it('leaves a picture of exactly the ceiling alone and shrinks one just above it', () => {
    setBoth(PHONE_PX)
    expect(outSize(4000, 4000, 0, FULL)).toEqual([4000, 4000])
    expect(outSize(4000, 4000, 0, FULL)).toEqual(oracle.outSize(4000, 4000, 0, FULL))
    const over = outSize(4001, 4000, 0, FULL)
    expect(over).toEqual(oracle.outSize(4001, 4000, 0, FULL))
    expect(over[0] * over[1]).toBeLessThan(4001 * 4000)
    setBoth(DESKTOP_PX)
    expect(outSize(10000, 10000, 0, FULL)).toEqual([10000, 10000])
    expect(outSize(10001, 10000, 0, FULL)).toEqual(oracle.outSize(10001, 10000, 0, FULL))
    expect(outSize(4001, 4000, 0, FULL)).toEqual([4001, 4000])
  })

  it('equals the oracle on both sides of each ceiling for fixed sizes, angles and crops', () => {
    const crops: Rect[] = [FULL, { x: 0.1, y: 0.2, w: 0.5, h: 0.6 }, { x: 0, y: 0, w: 1, h: 0.3 }, { x: 0.45, y: 0.45, w: 0.1, h: 0.1 }]
    for (const max of [PHONE_PX, DESKTOP_PX, 1, 1e4]) {
      setBoth(max)
      for (const [iw, ih] of [[4000, 3000], [3000, 4000], [2000, 2000], [3840, 2160], [6000, 4000], [8000, 6000], [12000, 9000], [9000, 12000], [1, 1], [50000, 300]]) {
        for (const a of ANGLES) for (const c of crops) expect(outSize(iw, ih, a, c), `${max} ${iw}x${ih} @ ${a}`).toEqual(oracle.outSize(iw, ih, a, c))
      }
    }
  })

  it('equals the oracle for 30000 random photos under the phone, desktop and odd ceilings', () => {
    const rnd = lcg(0x5eed02)
    const bad: string[] = []
    let under = 0, over = 0
    for (const max of [PHONE_PX, DESKTOP_PX, 2.5e6]) {
      setBoth(max)
      for (let i = 0; i < 10000; i++) {
        const iw = 1 + Math.floor(rnd() * 13000), ih = 1 + Math.floor(rnd() * 13000)
        const a = i % 3 === 0 ? 0 : (rnd() - 0.5) * 90
        const c = i % 4 === 0 ? FULL : randomRect(rnd)
        const mine = outSize(iw, ih, a, c), ref = oracle.outSize(iw, ih, a, c)
        const tag = `max ${max} ${iw}x${ih} @ ${a} ${JSON.stringify(c)}`
        if (mine.length !== 2 || mine[0] !== ref[0] || mine[1] !== ref[1]) bad.push(`parity ${tag}: ${mine} vs ${ref}`)
        if (!Number.isInteger(mine[0]) || !Number.isInteger(mine[1]) || mine[0] < 1 || mine[1] < 1) bad.push(`whole pixels ${tag}: ${mine}`)
        const { fw, fh } = frameDims(iw, ih, a), w = c.w * fw, h = c.h * fh
        if (w * h > max) {
          over++
          /* shrunk to the ceiling, give or take the rounding of each side */
          if (mine[0] * mine[1] > max + (mine[0] + mine[1]) / 2 + 1) bad.push(`ceiling ${tag}: ${mine}`)
          if (mine[0] > Math.round(w) || mine[1] > Math.round(h)) bad.push(`grew ${tag}: ${mine}`)
        } else {
          under++
          if (mine[0] !== Math.max(1, Math.round(w)) || mine[1] !== Math.max(1, Math.round(h))) bad.push(`untouched ${tag}: ${mine}`)
        }
      }
    }
    expect(bad.slice(0, 5)).toEqual([])
    expect(under).toBeGreaterThan(3000)
    expect(over).toBeGreaterThan(3000)
  })
})

describe('ratioN', () => {
  const KEYS: AspectKey[] = ['free', 'orig', '1:1', '4:5', '3:4', '3:2', '16:9', '9:16']

  it('is null for a free crop, 1 for the photo’s own shape, and the ratio in frame units otherwise', () => {
    expect(ratioN({ aspect: 'free', w: 4000, h: 3000 })).toBeNull()
    expect(ratioN({ aspect: 'orig', w: 4000, h: 3000 })).toBe(1)
    expect(ratioN({ aspect: '1:1', w: 4000, h: 3000 })).toBe(0.75)
    expect(ratioN({ aspect: '1:1', w: 3000, h: 4000 })).toBe(4 / 3)
  })

  it('equals the oracle for every key and random sizes', () => {
    const rnd = lcg(0x5eed03)
    const sizes: [number, number][] = [[4000, 3000], [3000, 4000], [2000, 2000], [3840, 2160], [1, 1]]
    for (let i = 0; i < 500; i++) sizes.push([1 + Math.floor(rnd() * 9000), 1 + Math.floor(rnd() * 9000)])
    const bad: string[] = []
    for (const [w, h] of sizes) for (const aspect of KEYS) {
      const mine = ratioN({ aspect, w, h }), ref = oracle.ratioN({ aspect, w, h })
      if (!Object.is(mine, ref)) bad.push(`${aspect} ${w}x${h}: ${mine} vs ${ref}`)
    }
    expect(bad.slice(0, 5)).toEqual([])
  })
})

describe('drawGeom', () => {
  /* No canvas in Node: a recording stand-in checks the order of the calls and their arguments. */
  function recorder() {
    const calls: [string, ...unknown[]][] = []
    const rec = (name: string) => (...args: unknown[]) => { calls.push([name, ...args]) }
    const ctx = { imageSmoothingQuality: 'low', save: rec('save'), restore: rec('restore'), scale: rec('scale'), translate: rec('translate'), rotate: rec('rotate'), drawImage: rec('drawImage') }
    return { calls, ctx }
  }
  const img = {} as CanvasImageSource

  it('draws the unrotated full frame straight onto the output, one pixel overscanned', () => {
    const { calls, ctx } = recorder()
    drawGeom(ctx as unknown as CanvasRenderingContext2D, img, 4000, 3000, 0, FULL, 800, 600)
    expect(ctx.imageSmoothingQuality).toBe('high')
    expect(calls).toEqual([
      ['save'],
      ['scale', 0.2, 0.2],
      ['translate', 2000, 1500],
      ['rotate', 0],
      ['drawImage', img, -2001, -1501, 4002, 3002],
      ['restore'],
    ])
  })

  it('scales by the cropped frame and moves the crop corner to the origin when rotated', () => {
    const { calls, ctx } = recorder()
    const rect: Rect = { x: 0.1, y: 0.2, w: 0.5, h: 0.25 }
    drawGeom(ctx as unknown as CanvasRenderingContext2D, img, 3000, 4000, -7.5, rect, 640, 480)
    const { fw, fh } = oracle.frameDims(3000, 4000, -7.5)
    expect(calls).toEqual([
      ['save'],
      ['scale', 640 / (0.5 * fw), 480 / (0.25 * fh)],
      ['translate', -0.1 * fw + fw / 2, -0.2 * fh + fh / 2],
      ['rotate', -7.5 * Math.PI / 180],
      ['drawImage', img, -1501, -2001, 3002, 4002],
      ['restore'],
    ])
  })
})
