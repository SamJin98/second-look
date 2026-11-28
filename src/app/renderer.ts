import { FULL, LOOKS, anKeyOf, buildLUTs, drawGeom, finalParams, frameDims, process, scoreCrop } from '@/engine'
import type { Analysis, BlurMap, LookId, Rect } from '@/engine'
import { TH, TW, analyze, cover, ctx2d, dpr, makeBlur, mk } from './canvas'
import { bump, cur, state } from './store'
import type { CropTile, MeterKey, Photo } from './store'

/* The stage pipeline: geometry (rotate, crop, scale) into geomC, color into procC, then paint. All of it stays outside React. */
let view: HTMLCanvasElement | null = null, vctx: CanvasRenderingContext2D | null = null
let histC: HTMLCanvasElement | null = null, hctx: CanvasRenderingContext2D | null = null
let geomC: HTMLCanvasElement | null = null, gctx: CanvasRenderingContext2D | null = null
let procC: HTMLCanvasElement | null = null, pctx: CanvasRenderingContext2D | null = null
let geomKey = '', srcData: ImageData | null = null, outData: ImageData | null = null, blurMap: BlurMap | null = null
let dest: Rect = { x: 0, y: 0, w: 1, h: 1 }
let rafId = 0, wantFast = false, idleT = 0

function buffers(): void {
  if (geomC) return
  geomC = mk(2, 2); gctx = ctx2d(geomC, true)
  procC = mk(2, 2); pctx = ctx2d(procC)
}

export const getDest = (): Rect => dest
export const getView = (): HTMLCanvasElement | null => view
export function invalidateGeom(): void { geomKey = '' }
export const curAn = (ph: Photo | undefined): Analysis | null => (ph && ph.an && ph.anKey === anKeyOf(ph) ? ph.an : null)

const lookCanvases = new Map<LookId, HTMLCanvasElement>()
export function lookCanvas(id: LookId): HTMLCanvasElement {
  let c = lookCanvases.get(id)
  if (!c) { c = mk(120, 90); lookCanvases.set(id, c) }
  return c
}

function ensureGeom(fast: boolean): void {
  const ph = cur() as Photo, proxy = ph.proxy as HTMLCanvasElement, v = view as HTMLCanvasElement
  const crop = state.tab === 'crop', rect = crop ? FULL : ph.crop
  const { fw, fh } = frameDims(proxy.width, proxy.height, ph.angle), ar = (rect.w * fw) / (rect.h * fh)
  const pad = (crop ? 26 : 12) * dpr()
  let dw = Math.max(40, v.width - 2 * pad), dh = Math.max(40, v.height - 2 * pad)
  if (dw / dh > ar) dw = dh * ar; else dh = dw / ar
  dest = { x: (v.width - dw) / 2, y: (v.height - dh) / 2, w: dw, h: dh }
  const cap = fast ? 1000 : 2048
  let gw = Math.min(dw, rect.w * fw)
  const long = Math.max(gw, gw / ar)
  if (long > cap) gw *= cap / long
  gw = Math.max(2, Math.round(gw))
  const gh = Math.max(2, Math.round(gw / ar))
  const key = [ph.id, ph.angle, rect.x, rect.y, rect.w, rect.h, gw, gh].join('|')
  if (key === geomKey) return
  geomKey = key
  const g = geomC as HTMLCanvasElement, p = procC as HTMLCanvasElement, gc = gctx as CanvasRenderingContext2D
  g.width = gw; g.height = gh; p.width = gw; p.height = gh
  drawGeom(gc, proxy, proxy.width, proxy.height, ph.angle, rect, gw, gh)
  srcData = gc.getImageData(0, 0, gw, gh); outData = new ImageData(gw, gh); blurMap = null
}

function renderColor(): void {
  const ph = cur() as Photo, P = finalParams(ph), g = geomC as HTMLCanvasElement, src = srcData as ImageData, out = outData as ImageData
  if (P.clarity && !blurMap) blurMap = makeBlur(g)
  process(src.data, out.data, g.width, g.height, 0, g.height, P, buildLUTs(P), P.clarity ? blurMap : null)
  ;(pctx as CanvasRenderingContext2D).putImageData(out, 0, 0)
  drawHist()
}

/* fast = a drag is in progress: draw at the 1000 px cap now and at full quality once it rests */
export function render(fast: boolean): void {
  if (!view) return
  wantFast = fast === false ? false : wantFast || fast
  if (!rafId) rafId = requestAnimationFrame(doRender)
}

function doRender(): void {
  rafId = 0
  const ph = cur()
  if (!view || !ph || !ph.proxy || view.width < 4) return
  const fast = wantFast
  wantFast = false
  ensureGeom(fast); renderColor(); paint()
  clearTimeout(idleT)
  idleT = window.setTimeout(() => {
    const now = cur()
    if (!view || !now || !now.proxy) return
    if (fast) { ensureGeom(false); renderColor(); paint() }
    onIdle()
  }, fast ? 180 : 60)
}

function onIdle(): void {
  const ph = cur()
  if (!ph || !ph.proxy) return
  const key = anKeyOf(ph)
  if (ph.anKey !== key) { ph.an = analyze(ph); ph.anKey = key; if (state.tab === 'crop') paint() }
  if (state.tab === 'crop') renderCrops()
  else { const t = ctx2d(ph.thumb); t.clearRect(0, 0, TW, TH); cover(t, procC as HTMLCanvasElement) }
  if (state.tab === 'color') renderLooks()
  renderMeters()
  bump()
}

export function paint(): void {
  const ph = cur(), c = vctx
  if (!ph || !view || !c || !geomC || !srcData) return
  c.clearRect(0, 0, view.width, view.height)
  c.imageSmoothingQuality = 'high'
  c.drawImage(state.compare ? geomC : (procC as HTMLCanvasElement), dest.x, dest.y, dest.w, dest.h)
  if (state.tab === 'crop') paintCrop(ph, c)
}

export const cropPx = (ph: Photo): Rect => ({ x: dest.x + ph.crop.x * dest.w, y: dest.y + ph.crop.y * dest.h, w: ph.crop.w * dest.w, h: ph.crop.h * dest.h })

function paintCrop(ph: Photo, c: CanvasRenderingContext2D): void {
  const r = cropPx(ph), d = dpr()
  c.save()
  c.fillStyle = 'rgba(10,12,12,0.6)'
  c.beginPath(); c.rect(dest.x, dest.y, dest.w, dest.h); c.rect(r.x, r.y, r.w, r.h); c.fill('evenodd')
  const line = (path: () => void, wid: number, col: string): void => { c.beginPath(); path(); c.lineWidth = wid * d; c.strokeStyle = col; c.stroke() }
  const guide = (path: () => void): void => { line(path, 2.2, 'rgba(0,0,0,0.3)'); line(path, 1, 'rgba(255,255,255,0.85)') }
  const X = (u: number): number => r.x + u * r.w, Y = (v: number): number => r.y + v * r.h
  const grid = (a: number, b: number): void => guide(() => { for (const u of [a, b]) { c.moveTo(X(u), r.y); c.lineTo(X(u), r.y + r.h); c.moveTo(r.x, Y(u)); c.lineTo(r.x + r.w, Y(u)) } })
  if (state.overlay === 'thirds') grid(1 / 3, 2 / 3)
  else if (state.overlay === 'phi') grid(0.382, 0.618)
  else if (state.overlay === 'diag') guide(() => { c.moveTo(r.x, r.y); c.lineTo(X(1), Y(1)); c.moveTo(X(1), r.y); c.lineTo(r.x, Y(1)) })
  else if (state.overlay === 'center') guide(() => { c.moveTo(X(0.5), r.y); c.lineTo(X(0.5), Y(1)); c.moveTo(r.x, Y(0.5)); c.lineTo(X(1), Y(0.5)) })
  else if (state.overlay === 'spiral') guide(() => {
    c.save(); c.translate(r.x, r.y); c.scale(r.w, r.h)
    if (state.spiral & 1) { c.translate(1, 0); c.scale(-1, 1) }
    if (state.spiral & 2) { c.translate(0, 1); c.scale(1, -1) }
    let x = 0, y = 0, w = 1, h = 1
    const k = 0.6180339887, PI = Math.PI
    for (let i = 0; i < 10; i++) {
      const m = i % 4
      if (m === 0) { const s = w * k; c.ellipse(x + s, y + h, s, h, 0, PI, 1.5 * PI); c.moveTo(x + s, y); c.lineTo(x + s, y + h); c.moveTo(x + s, y); x += s; w -= s }
      else if (m === 1) { const s = h * k; c.ellipse(x, y + s, w, s, 0, 1.5 * PI, 2 * PI); c.moveTo(x, y + s); c.lineTo(x + w, y + s); y += s; h -= s }
      else if (m === 2) { const s = w * k; c.moveTo(x + w, y); c.ellipse(x + w - s, y, s, h, 0, 0, 0.5 * PI); c.moveTo(x + w - s, y); c.lineTo(x + w - s, y + h); c.moveTo(x + w - s, y + h); w -= s }
      else { const s = h * k; c.moveTo(x + w, y + h); c.ellipse(x + w, y + h - s, w, s, 0, 0.5 * PI, PI); c.moveTo(x, y + h - s); c.lineTo(x + w, y + h - s); c.moveTo(x, y + h - s); h -= s }
    }
    c.restore()
  })
  const B = curAn(ph)?.subject.box
  if (B) { /* the subject the crops are built around; tap the photo to move it */
    const sb = (): void => c.rect(dest.x + B.x0 * dest.w, dest.y + B.y0 * dest.h, (B.x1 - B.x0) * dest.w, (B.y1 - B.y0) * dest.h)
    c.setLineDash([5 * d, 4 * d]); line(sb, 3, 'rgba(0,0,0,0.35)'); line(sb, 1.5, '#fbb927'); c.setLineDash([])
  }
  line(() => c.rect(r.x, r.y, r.w, r.h), 3, 'rgba(0,0,0,0.4)'); line(() => c.rect(r.x, r.y, r.w, r.h), 1.5, '#fff')
  const L = Math.min(22 * d, r.w / 3, r.h / 3)
  line(() => { for (const [cx, cy, sx, sy] of [[r.x, r.y, 1, 1], [r.x + r.w, r.y, -1, 1], [r.x, r.y + r.h, 1, -1], [r.x + r.w, r.y + r.h, -1, -1]]) { c.moveTo(cx + sx * L, cy); c.lineTo(cx, cy); c.lineTo(cx, cy + sy * L) } }, 4, '#fff')
  c.restore()
}

/* histogram of what is on screen, with how much is clipped at each end */
export function drawHist(): void {
  if (!outData) return
  const d = outData.data, R = new Uint32Array(256), G = new Uint32Array(256), B = new Uint32Array(256)
  let n = 0, hi = 0, lo = 0
  for (let i = 0; i < d.length; i += 16) { const r = d[i], g = d[i + 1], b = d[i + 2]; R[r]++; G[g]++; B[b]++; n++; if (r > 252 || g > 252 || b > 252) hi++; if (r < 3 && g < 3 && b < 3) lo++ }
  if (histC && hctx) {
    let mx = 1
    for (let i = 4; i < 252; i++) mx = Math.max(mx, R[i], G[i], B[i])
    const W = histC.width, H = histC.height, c = hctx
    c.globalCompositeOperation = 'source-over'; c.fillStyle = '#17191a'; c.fillRect(0, 0, W, H)
    c.strokeStyle = '#2c3031'; c.lineWidth = 1; c.beginPath()
    for (let k = 1; k < 4; k++) { c.moveTo(W * k / 4 + 0.5, 0); c.lineTo(W * k / 4 + 0.5, H) }
    c.stroke()
    c.globalCompositeOperation = 'lighter'
    for (const [a, col] of [[R, '#d84c4c'], [G, '#3fae5c'], [B, '#3f7fe0']] as const) {
      c.fillStyle = col; c.beginPath(); c.moveTo(0, H)
      for (let i = 0; i < 256; i++) c.lineTo(i / 255 * W, H - Math.min(1, Math.sqrt(a[i] / mx)) * (H - 4))
      c.lineTo(W, H); c.fill()
    }
    c.globalCompositeOperation = 'source-over'
  }
  const hiP = n ? hi / n : 0, loP = n ? lo / n : 0
  if (!state.clip || hiP !== state.clip.hi || loP !== state.clip.lo) { state.clip = { hi: hiP, lo: loP }; bump('clip') }
}

/* the nine styles on this photo: the frame as shown, small, with each style in turn */
function renderLooks(): void {
  const ph = cur(), g = geomC
  if (!ph || !srcData || !g) return
  const t = mk(120, 90), tx = ctx2d(t, true)
  const s = Math.max(120 / g.width, 90 / g.height)
  tx.drawImage(g, (120 - g.width * s) / 2, (90 - g.height * s) / 2, g.width * s, g.height * s)
  const src = tx.getImageData(0, 0, 120, 90), bl = makeBlur(t)
  for (const L of LOOKS) {
    const P = finalParams(ph, L.id), out = new ImageData(120, 90)
    process(src.data, out.data, 120, 90, 0, 90, P, buildLUTs(P), P.clarity ? bl : null)
    ctx2d(lookCanvas(L.id)).putImageData(out, 0, 0)
  }
}

const sameRect = (a: Rect, b: Rect): boolean => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.w - b.w) + Math.abs(a.h - b.h) < 0.004

export function renderCrops(): void {
  const ph = cur()
  if (!ph) return
  const an = curAn(ph), p = procC
  if (state.tab !== 'crop' || !an || !p) { state.crops = []; return }
  const { fw, fh } = frameDims(ph.w, ph.h, ph.angle)
  const list: Omit<CropTile, 'canvas' | 'selected'>[] = [{ key: 'full', aspect: 'free', rect: FULL }, ...an.crops]
  const exact = list.find((t) => t.aspect === ph.aspect && sameRect(ph.crop, t.rect)) || list.find((t) => sameRect(ph.crop, t.rect)) // one tile at most
  state.crops = list.map((s) => {
    const ar = (s.rect.w * fw) / (s.rect.h * fh), cw = ar >= 4 / 3 ? 160 : Math.max(8, Math.round(120 * ar)), chh = ar >= 4 / 3 ? Math.max(8, Math.round(160 / ar)) : 120
    const c = mk(cw, chh), x = ctx2d(c)
    x.imageSmoothingQuality = 'high'
    c.style.width = Math.min(100, ar / (4 / 3) * 100) + '%'; c.style.height = 'auto'
    x.drawImage(p, s.rect.x * p.width, s.rect.y * p.height, s.rect.w * p.width, s.rect.h * p.height, 0, 0, cw, chh)
    return { ...s, canvas: c, selected: s === exact }
  })
}

export function renderMeters(): void {
  const ph = cur(), an = curAn(ph)
  if (!ph || !an) { state.meters = []; return }
  const s = scoreCrop(an, ph.crop)
  const rows: [MeterKey, number | null][] = [['mt.all', s.score], ['mt.subject', s.hasSubj ? s.comp : null], ['mt.keep', s.keep], ['mt.clean', s.clean], ['mt.horizon', s.hz]]
  state.meters = rows.map(([key, value]) => ({ key, value }))
}

export function cropChanged(): void { paint(); renderCrops(); renderMeters(); bump() }
export function refreshPanels(): void { renderCrops(); renderMeters(); bump() }

export function attachView(canvas: HTMLCanvasElement, stage: HTMLElement): () => void {
  buffers()
  view = canvas; vctx = ctx2d(canvas)
  const ro = new ResizeObserver(() => {
    const b = stage.getBoundingClientRect(), w = Math.round(b.width * dpr()), h = Math.round(b.height * dpr())
    if (w < 4 || h < 4 || (w === canvas.width && h === canvas.height)) return
    canvas.width = w; canvas.height = h; geomKey = ''
    const ph = cur()
    if (ph && ph.proxy) { ensureGeom(true); renderColor(); paint() } // sizing a canvas clears it
    render(false)
  })
  ro.observe(stage)
  render(false)
  return () => {
    ro.disconnect()
    cancelAnimationFrame(rafId); rafId = 0
    clearTimeout(idleT)
    if (view === canvas) { view = null; vctx = null }
  }
}

export function attachHist(canvas: HTMLCanvasElement): () => void {
  histC = canvas; hctx = ctx2d(canvas)
  drawHist()
  return () => { if (histC === canvas) { histC = null; hctx = null } }
}
