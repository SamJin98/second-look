import { createRequire } from 'node:module'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CRC, crc32, zipStore } from './zip'
import type { ZipEntry } from './zip'

interface Oracle {
  CRC: Uint32Array
  crc32(u8: Uint8Array): number
  zipStore(files: ZipEntry[]): Blob
}
const oracle: Oracle = createRequire(import.meta.url)('../../legacy/oracle.cjs')

function lcg(seed: number): () => number {
  let s = seed >>> 0
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}
function randomBytes(rnd: () => number, n: number): Uint8Array<ArrayBuffer> {
  const u = new Uint8Array(n)
  for (let i = 0; i < n; i++) u[i] = Math.floor(rnd() * 256)
  return u
}
const ascii = (s: string) => new TextEncoder().encode(s)
const bytesOf = async (b: Blob) => new Uint8Array(await b.arrayBuffer())
function firstDiff(a: Uint8Array, b: Uint8Array): number {
  if (a.length !== b.length) return Math.min(a.length, b.length)
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return i
  return -1
}

interface Parsed {
  name: string
  data: Uint8Array
  local: { version: number; flags: number; method: number; time: number; date: number; crc: number; csize: number; usize: number; nameLen: number; extraLen: number }
  central: { made: number; version: number; flags: number; method: number; time: number; date: number; crc: number; csize: number; usize: number; nameLen: number; extraLen: number; commentLen: number; disk: number; iattr: number; eattr: number; offset: number }
}
/* A strict reader for exactly the subset zipStore writes; it fails on anything out of place. */
function parseZip(u8: Uint8Array): { entries: Parsed[]; end: { count: number; total: number; cdSize: number; cdOffset: number; commentLen: number; disk: number; cdDisk: number } } {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), dec = new TextDecoder('utf-8', { fatal: true })
  const e = u8.length - 22
  expect(e).toBeGreaterThanOrEqual(0)
  expect(dv.getUint32(e, true)).toBe(0x06054b50)
  const end = { disk: dv.getUint16(e + 4, true), cdDisk: dv.getUint16(e + 6, true), count: dv.getUint16(e + 8, true), total: dv.getUint16(e + 10, true), cdSize: dv.getUint32(e + 12, true), cdOffset: dv.getUint32(e + 16, true), commentLen: dv.getUint16(e + 20, true) }
  expect(end.cdOffset + end.cdSize).toBe(e)
  const entries: Parsed[] = []
  let c = end.cdOffset, expectedLocal = 0
  for (let i = 0; i < end.total; i++) {
    expect(dv.getUint32(c, true)).toBe(0x02014b50)
    const central = { made: dv.getUint16(c + 4, true), version: dv.getUint16(c + 6, true), flags: dv.getUint16(c + 8, true), method: dv.getUint16(c + 10, true), time: dv.getUint16(c + 12, true), date: dv.getUint16(c + 14, true), crc: dv.getUint32(c + 16, true), csize: dv.getUint32(c + 20, true), usize: dv.getUint32(c + 24, true), nameLen: dv.getUint16(c + 28, true), extraLen: dv.getUint16(c + 30, true), commentLen: dv.getUint16(c + 32, true), disk: dv.getUint16(c + 34, true), iattr: dv.getUint16(c + 36, true), eattr: dv.getUint32(c + 38, true), offset: dv.getUint32(c + 42, true) }
    const cname = u8.subarray(c + 46, c + 46 + central.nameLen)
    c += 46 + central.nameLen + central.extraLen + central.commentLen
    const l = central.offset
    expect(l).toBe(expectedLocal) // entries are laid out back to back, in order
    expect(dv.getUint32(l, true)).toBe(0x04034b50)
    const local = { version: dv.getUint16(l + 4, true), flags: dv.getUint16(l + 6, true), method: dv.getUint16(l + 8, true), time: dv.getUint16(l + 10, true), date: dv.getUint16(l + 12, true), crc: dv.getUint32(l + 14, true), csize: dv.getUint32(l + 18, true), usize: dv.getUint32(l + 22, true), nameLen: dv.getUint16(l + 26, true), extraLen: dv.getUint16(l + 28, true) }
    const lname = u8.subarray(l + 30, l + 30 + local.nameLen)
    expect(Array.from(lname)).toEqual(Array.from(cname))
    const start = l + 30 + local.nameLen + local.extraLen
    entries.push({ name: dec.decode(cname), data: u8.subarray(start, start + local.csize), local, central })
    expectedLocal = start + local.csize
  }
  expect(c).toBe(e)
  expect(expectedLocal).toBe(end.cdOffset)
  return { entries, end }
}
const dosTime = (t: number) => ({ h: t >> 11, m: (t >> 5) & 63, s: (t & 31) * 2 })
const dosDate = (d: number) => ({ y: (d >> 9) + 1980, mo: (d >> 5) & 15, d: d & 31 })

afterEach(() => { vi.useRealTimers() })

describe('crc32', () => {
  it('has the same table as the original', () => {
    expect(CRC).toBeInstanceOf(Uint32Array)
    expect(Array.from(CRC)).toEqual(Array.from(oracle.CRC))
    expect(CRC[0]).toBe(0)
    expect(CRC[1]).toBe(0x77073096)
    expect(CRC[255]).toBe(0x2d02ef8d)
  })
  it('matches the published check values', () => {
    expect(crc32(ascii('123456789'))).toBe(0xcbf43926)
    expect(crc32(new Uint8Array(0))).toBe(0)
    expect(crc32(ascii('a'))).toBe(0xe8b7be43)
    expect(crc32(ascii('The quick brown fox jumps over the lazy dog'))).toBe(0x414fa339)
    expect(crc32(new Uint8Array(32))).toBe(0x190a55ad)
    expect(crc32(new Uint8Array(32).fill(255))).toBe(0xff6cab0b)
  })
  it('matches the original on random buffers of many sizes', () => {
    const rnd = lcg(20240501)
    const sizes = [0, 1, 2, 3, 4, 7, 8, 15, 16, 255, 256, 257, 1023, 4096, 65535, 65536, 70001]
    for (let i = 0; i < 60; i++) sizes.push(Math.floor(rnd() * 5000))
    for (const n of sizes) {
      const u = randomBytes(rnd, n), c = crc32(u)
      expect(c).toBe(oracle.crc32(u))
      expect(c).toBeGreaterThanOrEqual(0)
      expect(Number.isInteger(c)).toBe(true)
    }
  })
  it('always returns an unsigned value, also when the top bit is set', () => {
    for (const n of [1, 2, 3, 100]) {
      const zero = new Uint8Array(n), ones = new Uint8Array(n).fill(255)
      expect(crc32(zero)).toBe(oracle.crc32(zero))
      expect(crc32(ones)).toBe(oracle.crc32(ones))
    }
    expect(crc32(new Uint8Array(1))).toBe(0xd202ef8d)
  })
  it('reads a subarray view, not its whole buffer', () => {
    const u = randomBytes(lcg(7), 300), v = u.subarray(17, 211)
    expect(crc32(v)).toBe(crc32(v.slice()))
    expect(crc32(v)).toBe(oracle.crc32(v))
  })
})

describe('zipStore', () => {
  const rnd = lcg(99)
  const files: ZipEntry[] = [
    { name: 'IMG_0001-二看.jpg', bytes: randomBytes(rnd, 1234) },
    { name: 'plain.jpg', bytes: randomBytes(rnd, 1) },
    { name: '照片 (2)-second-look.jpg', bytes: randomBytes(rnd, 70001) },
    { name: 'empty.jpg', bytes: new Uint8Array(0) },
    { name: 'café 📷 ñ.jpg', bytes: randomBytes(rnd, 513) },
  ]
  const when = new Date(2026, 10, 27, 13, 45, 59)

  it('writes local headers, a central directory and an end record that read back', async () => {
    const blob = zipStore(files, when)
    expect(blob.type).toBe('application/zip')
    const u8 = await bytesOf(blob), { entries, end } = parseZip(u8)
    expect(end).toMatchObject({ count: files.length, total: files.length, commentLen: 0, disk: 0, cdDisk: 0 })
    expect(entries.length).toBe(files.length)
    let size = 22
    entries.forEach((en, i) => {
      const f = files[i], nameLen = new TextEncoder().encode(f.name).length
      expect(en.name).toBe(f.name)
      expect(Array.from(en.data)).toEqual(Array.from(f.bytes))
      expect(en.local).toEqual({ version: 20, flags: 0x0800, method: 0, time: en.central.time, date: en.central.date, crc: crc32(f.bytes), csize: f.bytes.length, usize: f.bytes.length, nameLen, extraLen: 0 })
      expect(en.central).toMatchObject({ made: 20, version: 20, flags: 0x0800, method: 0, crc: crc32(f.bytes), csize: f.bytes.length, usize: f.bytes.length, nameLen, extraLen: 0, commentLen: 0, disk: 0, iattr: 0, eattr: 0 })
      expect(crc32(en.data)).toBe(en.central.crc)
      size += 30 + 46 + 2 * nameLen + f.bytes.length
    })
    expect(u8.length).toBe(size)
    expect(blob.size).toBe(size)
  })

  it('sets the UTF-8 name flag on every entry and round-trips non-ASCII names', async () => {
    const { entries } = parseZip(await bytesOf(zipStore(files, when)))
    for (const en of entries) {
      expect(en.local.flags & 0x0800).toBe(0x0800)
      expect(en.central.flags & 0x0800).toBe(0x0800)
    }
    expect(entries.map((en) => en.name)).toEqual(files.map((f) => f.name))
    expect(entries[4].central.nameLen).toBeGreaterThan(files[4].name.length) // multi-byte names are counted in bytes
  })

  it('stamps the local clock as a DOS date and time', async () => {
    const { entries } = parseZip(await bytesOf(zipStore(files, when)))
    for (const en of entries) {
      expect(dosDate(en.central.date)).toEqual({ y: 2026, mo: 11, d: 27 })
      expect(dosTime(en.central.time)).toEqual({ h: 13, m: 45, s: 58 }) // two-second resolution, rounded down
      expect(en.local.date).toBe(en.central.date)
      expect(en.local.time).toBe(en.central.time)
    }
  })

  it('clamps years before 1980 and handles the ends of the range', async () => {
    const one: ZipEntry[] = [{ name: 'a', bytes: new Uint8Array([1, 2, 3]) }]
    const cases: [Date, { y: number; mo: number; d: number }, { h: number; m: number; s: number }][] = [
      [new Date(1975, 5, 15, 0, 0, 0), { y: 1980, mo: 6, d: 15 }, { h: 0, m: 0, s: 0 }],
      [new Date(1980, 0, 1, 0, 0, 1), { y: 1980, mo: 1, d: 1 }, { h: 0, m: 0, s: 0 }],
      [new Date(2099, 11, 31, 23, 59, 59), { y: 2099, mo: 12, d: 31 }, { h: 23, m: 59, s: 58 }],
      [new Date(2024, 1, 29, 12, 30, 30), { y: 2024, mo: 2, d: 29 }, { h: 12, m: 30, s: 30 }],
    ]
    for (const [now, d, t] of cases) {
      const { entries } = parseZip(await bytesOf(zipStore(one, now)))
      expect(dosDate(entries[0].central.date)).toEqual(d)
      expect(dosTime(entries[0].central.time)).toEqual(t)
    }
  })

  it('writes only an end record for an empty list', async () => {
    const u8 = await bytesOf(zipStore([], when)), { entries, end } = parseZip(u8)
    expect(u8.length).toBe(22)
    expect(entries).toEqual([])
    expect(end).toEqual({ disk: 0, cdDisk: 0, count: 0, total: 0, cdSize: 0, cdOffset: 0, commentLen: 0 })
  })

  it('does not copy or change the input bytes', async () => {
    const copy = files.map((f) => f.bytes.slice())
    await bytesOf(zipStore(files, when))
    files.forEach((f, i) => expect(Array.from(f.bytes)).toEqual(Array.from(copy[i])))
  })

  it('is byte for byte the original when both read the same clock', async () => {
    const r = lcg(4242)
    const clocks = [when, new Date(1975, 5, 15, 7, 8, 9), new Date(2000, 0, 1, 0, 0, 0), new Date(2099, 11, 31, 23, 59, 59), new Date(2031, 6, 4, 18, 3, 21)]
    for (const clock of clocks) {
      const list: ZipEntry[] = []
      const count = Math.floor(r() * 6)
      for (let i = 0; i < count; i++) list.push({ name: (r() < 0.5 ? '照片' : 'photo') + ' ' + i + (r() < 0.3 ? ' é📷' : '') + '.jpg', bytes: randomBytes(r, Math.floor(r() * 3000)) })
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(clock)
      const theirs = oracle.zipStore(list), oursDefault = zipStore(list)
      vi.useRealTimers()
      const ours = zipStore(list, clock)
      const a = await bytesOf(theirs), b = await bytesOf(oursDefault), c = await bytesOf(ours)
      expect(theirs.type).toBe(ours.type)
      expect(b.length).toBe(a.length)
      expect(c.length).toBe(a.length)
      expect(firstDiff(b, a)).toBe(-1)
      expect(firstDiff(c, a)).toBe(-1)
    }
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(when)
    const a = await bytesOf(oracle.zipStore(files)), b = await bytesOf(zipStore(files))
    expect(firstDiff(b, a)).toBe(-1)
  })
})
