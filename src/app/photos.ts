import { DEF, FULL, LOOK_AMT, buildLUTs, finalParams, initPhotoFrom, process } from '@/engine'
import { tr } from '@/i18n'
import { TH, TW, analyze, cover, ctx2d, makeBlur, mk, tick } from './canvas'
import { notify } from './notify'
import { invalidateGeom, refreshPanels, render } from './renderer'
import { bump, cur, state } from './store'
import type { Photo } from './store'

type Decoded = ImageBitmap | HTMLImageElement
export async function decode(file: Blob): Promise<Decoded> {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch { /* fall through */ }
  const url = URL.createObjectURL(file)
  try { const img = new Image(); img.src = url; await img.decode(); return img } finally { setTimeout(() => URL.revokeObjectURL(url), 1000) }
}
export const imgW = (i: Decoded | HTMLCanvasElement): number => (i as HTMLImageElement).naturalWidth || i.width
export const imgH = (i: Decoded | HTMLCanvasElement): number => (i as HTMLImageElement).naturalHeight || i.height

let uid = 0
export function newPhoto(name: string): Photo {
  return {
    id: ++uid, name, file: null, sample: false, w: 0, h: 0, proxy: null, thumb: mk(TW, TH), thumb0: null, base: null, fix: {},
    adjust: { ...DEF }, look: 'none', lookAmt: LOOK_AMT, angle: 0, crop: { ...FULL }, aspect: 'free', subj: null, an: null, anKey: '', busy: false,
  }
}

/* strip thumbnail: the stored small original with this photo's current grade */
export function gradeThumb(ph: Photo): void {
  if (!ph.thumb0) return
  const src = ctx2d(ph.thumb0, true).getImageData(0, 0, TW, TH), P = finalParams(ph)
  process(src.data, src.data, TW, TH, 0, TH, P, buildLUTs(P), P.clarity ? makeBlur(ph.thumb0) : null)
  ctx2d(ph.thumb).putImageData(src, 0, 0)
}

/* The working copy is at most 2048 px on its long side; only four photos keep one, since each can take 16 MB. */
const lru: Photo[] = []
async function ensureProxy(ph: Photo): Promise<void> {
  if (!ph.proxy) {
    const img = await decode(ph.file as File)
    const iw = imgW(img), ih = imgH(img)
    if (!(iw > 0 && ih > 0)) throw new Error('empty image')
    const s = Math.min(1, 2048 / Math.max(iw, ih))
    const c = mk(Math.max(1, Math.round(iw * s)), Math.max(1, Math.round(ih * s)))
    const x = ctx2d(c)
    x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height)
    if ('close' in img) img.close()
    ph.w = iw; ph.h = ih; ph.proxy = c
  }
  if (!ph.sample) {
    const i = lru.indexOf(ph)
    if (i >= 0) lru.splice(i, 1)
    lru.push(ph)
    for (let k = 0; lru.length > 4 && k < lru.length;) {
      const old = lru[k]
      if (old === cur() || old === ph) { k++; continue }
      lru.splice(k, 1); old.proxy = null; old.an = null; old.anKey = ''
    }
  }
}

/* measure once, on the untouched photo, so later straightening or cropping does not shift the advice */
function prepare(ph: Photo): void {
  ph.thumb0 = mk(TW, TH)
  cover(ctx2d(ph.thumb0), ph.proxy as HTMLCanvasElement)
  ph.angle = 0; ph.subj = null
  initPhotoFrom(ph, analyze(ph))
  gradeThumb(ph)
}

let adding = false
const pending: File[] = []
export async function addFiles(files: Iterable<File>): Promise<void> {
  const all = [...files], list = all.filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif|avif|gif|bmp)$/i.test(f.name))
  if (!list.length) { if (all.length && !adding) notify(tr(state.lang, 't.bad', { n: all.length }), 4000); return }
  pending.push(...list)
  if (adding) return // the running loop picks these up
  adding = true
  let first = true, failed = 0, heic = 0, done = 0, ok = 0
  try {
    while (pending.length) {
      const f = pending.shift() as File
      notify(tr(state.lang, 't.reading', { i: ++done, n: done + pending.length }), 0)
      const ph = newPhoto(f.name)
      ph.file = f
      try { await ensureProxy(ph); prepare(ph) } catch { failed++; if (/hei[cf]/i.test(f.name + f.type)) heic++; continue }
      if (state.photos.length === 1 && state.photos[0].sample) { state.photos = []; state.cur = -1 }
      state.photos.push(ph); state.empty = false; ok++
      if (first) { first = false; await select(state.photos.length - 1) } else bump()
      await tick()
    }
  } finally { adding = false }
  if (failed) notify(tr(state.lang, heic ? 't.heic' : 't.bad', { n: failed }), 7000)
  else notify(tr(state.lang, 't.added', { n: ok }), 1800)
  bump()
}

let selectSeq = 0, decoding: Promise<void> = Promise.resolve()
export async function select(i: number): Promise<void> {
  const ph = state.photos[i]
  if (!ph) return
  const seq = ++selectSeq
  if (!ph.proxy) { ph.busy = true; bump() } // answer the tap at once
  const turn = decoding.then(async () => { if (seq === selectSeq) await ensureProxy(ph) }) // one full-size decode at a time
  decoding = turn.catch(() => {})
  try { await turn } catch { ph.busy = false; bump(); if (seq === selectSeq) notify(tr(state.lang, 't.read'), 3000); return }
  ph.busy = false
  if (seq !== selectSeq || !state.photos.includes(ph) || !ph.proxy) { bump(); return } // a later tap won
  state.cur = state.photos.indexOf(ph); state.empty = false
  invalidateGeom()
  if (!ph.base) prepare(ph)
  refreshPanels()
  render(false)
}

/* Moraine Lake, Banff National Park. Photo by Gorgo (Wikimedia Commons), released into the public domain by the author.
   It is shown shot badly on purpose (dark, flat and too cool) so there is something to fix. */
async function makeSample(): Promise<HTMLCanvasElement> {
  const img = new Image()
  img.src = import.meta.env.BASE_URL + 'sample.jpg'
  await img.decode()
  const iw = img.naturalWidth, ih = img.naturalHeight, W = Math.min(iw, 2048), H = Math.round(W * ih / iw)
  const c = mk(W, H), x = ctx2d(c, true)
  x.imageSmoothingQuality = 'high'
  x.drawImage(img, 0, 0, W, H)
  let seed = 20261112
  const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
  const id = x.getImageData(0, 0, W, H), d = id.data
  for (let i = 0; i < d.length; i += 4) {
    const nz = (rnd() - 0.5) * 6
    d[i] = (d[i] * 0.5 + 16) * 0.95 + nz; d[i + 1] = d[i + 1] * 0.5 + 16 + nz; d[i + 2] = (d[i + 2] * 0.5 + 16) * 1.06 + nz
  }
  x.putImageData(id, 0, 0)
  return c
}

export function loadSample(): Promise<void> {
  return makeSample().then((cv) => {
    if (state.photos.length) return // the user was faster
    const ph = newPhoto('sample')
    ph.sample = true; ph.proxy = cv; ph.w = cv.width; ph.h = cv.height
    state.photos.push(ph)
    return select(0)
  }).catch(() => { if (!state.photos.length) { state.empty = true; bump() } }) // no sample: invite photos instead
}
