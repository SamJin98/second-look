import { PHONE_PX, buildLUTs, drawGeom, finalParams, getMaxPx, outSize, process, setMaxPx, zipStore } from '@/engine'
import type { ZipEntry } from '@/engine'
import { tr } from '@/i18n'
import { makeBlur, mk, tick } from './canvas'
import { notify } from './notify'
import { decode, imgH, imgW } from './photos'
import { bump, cur, state } from './store'
import type { Photo } from './store'

/* The downloads capability of a claude.ai artifact page, when the app runs inside one. */
interface Downloads { save(file: { filename: string; data: Blob }): Promise<unknown> }
interface ClaudeHost { use?: (name: 'downloads') => Promise<Downloads> }
declare global {
  interface Window { claude?: ClaudeHost }
}

let dlP: Promise<Downloads | null> = Promise.resolve(null)
/* in-app browsers that ignore downloads: show the picture to long-press instead */
let noAnchorDl = false

export function initSave(): void {
  const host = window.claude
  dlP = host && host.use ? host.use('downloads').catch(() => null) : Promise.resolve(null)
  noAnchorDl = !('download' in HTMLAnchorElement.prototype) || /MicroMessenger|Weibo|\bQQ\/|AlipayClient|DingTalk|FBAN|FBAV|Instagram|\bLine\//i.test(navigator.userAgent)
  state.canZip = !noAnchorDl
  void dlP.then((d) => { if (window.claude) { state.canZip = !!d; bump() } })
}

/* a canvas beyond the browser's limit either has no context or silently draws nothing */
function canvasOk(c: HTMLCanvasElement, x: CanvasRenderingContext2D | null): boolean {
  try {
    if (!x) return false
    x.fillStyle = '#000'; x.fillRect(c.width - 1, c.height - 1, 1, 1)
    return x.getImageData(c.width - 1, c.height - 1, 1, 1).data[3] === 255
  } catch { return false }
}

export async function renderFull(ph: Photo, onProg?: (p: number) => void): Promise<Blob> {
  const img = ph.sample ? (ph.proxy as HTMLCanvasElement) : await decode(ph.file as File)
  const iw = imgW(img), ih = imgH(img)
  let [ow, oh] = outSize(iw, ih, ph.angle, ph.crop), c = mk(ow, oh)
  let x = c.getContext('2d', { willReadFrequently: true })
  if (!canvasOk(c, x) && getMaxPx() > PHONE_PX) { /* this browser cannot hold a canvas that large: fall back to the phone limit */
    c.width = c.height = 1; setMaxPx(PHONE_PX); bump()
    ;[ow, oh] = outSize(iw, ih, ph.angle, ph.crop); c = mk(ow, oh); x = c.getContext('2d', { willReadFrequently: true })
  }
  const cx = x as CanvasRenderingContext2D
  drawGeom(cx, img, iw, ih, ph.angle, ph.crop, ow, oh)
  if ('close' in img) img.close()
  const P = finalParams(ph), L = buildLUTs(P), blur = P.clarity ? makeBlur(c) : null
  const rows = Math.max(16, Math.floor(1.5e6 / ow))
  let last = performance.now()
  for (let y = 0; y < oh; y += rows) {
    const hh = Math.min(rows, oh - y), id = cx.getImageData(0, y, ow, hh)
    process(id.data, id.data, ow, hh, y, oh, P, L, blur)
    cx.putImageData(id, 0, y)
    if (onProg) onProg((y + hh) / oh)
    if (performance.now() - last > 40) { await tick(); last = performance.now() }
  }
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', 0.92))
  c.width = c.height = 1
  if (!blob) throw new Error('encode failed')
  return blob
}

export const outName = (ph: Pick<Photo, 'sample' | 'name'>): string =>
  (ph.sample ? 'sample' : ph.name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '_') || 'photo') + '-secondlook.jpg'

/* two photos with the same name become name.jpg and name-2.jpg inside the zip */
export function uniqueName(name: string, taken: Set<string>): string {
  let out = name, k = 2
  while (taken.has(out)) out = name.replace(/\.jpg$/, `-${k++}.jpg`)
  taken.add(out)
  return out
}

async function saveBlob(blob: Blob, filename: string): Promise<void> {
  const T = (k: Parameters<typeof tr>[1]): string => tr(state.lang, k)
  const dl = await dlP
  if (dl) {
    try { await dl.save({ filename, data: blob }); notify(T('t.saved'), 3000); return }
    catch (e) {
      const code = (e as { code?: string } | null)?.code
      if (code === 'declined' || code === 'rate_limited') { notify(T(code === 'declined' ? 't.cancel' : 't.wait')); return }
    }
  }
  const url = URL.createObjectURL(blob)
  if (!window.claude && !noAnchorDl) {
    const a = document.createElement('a')
    a.href = url; a.download = filename
    document.body.append(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
    notify(T('t.saved'), 3000)
    return
  }
  if (/\.zip$/.test(filename)) { URL.revokeObjectURL(url); notify(T('t.zip'), 4000); return }
  state.sheet = { url, name: filename }
  bump()
}

export function closeSheet(): void {
  if (!state.sheet) return
  URL.revokeObjectURL(state.sheet.url)
  state.sheet = null
  bump()
}

function setSaving(which: 'one' | 'all' | null, p = 0, i = 0, n = 0): void {
  state.saving = which ? { which, p, i, n } : null
  bump()
}

export async function save(): Promise<void> {
  const ph = cur()
  if (!ph || state.saving) return
  setSaving('one')
  let blob: Blob | null = null, shown = 0
  try {
    blob = await renderFull(ph, (p) => { const v = Math.round(p * 100); if (v !== shown) { shown = v; setSaving('one', v) } })
  } catch { notify(tr(state.lang, 't.fail'), 5000) }
  setSaving(null)
  if (blob) await saveBlob(blob, outName(ph))
}

export async function saveAll(): Promise<void> {
  if (state.saving) return
  if (!state.canZip) { notify(tr(state.lang, 't.zip'), 4000); return }
  const list = state.photos.filter((p) => !p.sample), files: ZipEntry[] = [], names = new Set<string>()
  let failed = 0
  for (let i = 0; i < list.length; i++) {
    setSaving('all', 0, i + 1, list.length)
    try {
      const blob = await renderFull(list[i])
      files.push({ name: uniqueName(outName(list[i]), names), bytes: new Uint8Array(await blob.arrayBuffer()) })
    } catch { failed++ }
  }
  setSaving(null)
  if (!files.length) { notify(tr(state.lang, 't.fail'), 4000); return }
  await saveBlob(zipStore(files), 'second-look-photos.zip')
  if (failed) notify(tr(state.lang, 't.partial', { n: failed }), 5000)
}
