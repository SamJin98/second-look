import { DEF, FULL, LOOK_AMT, applyDefaults, clamp, cropFor, isSplit, layers, needsFix, ratioN, resize, setFixes } from '@/engine'
import type { AspectKey, Fix, LookId, OverlayKey, ParamKey } from '@/engine'
import { tr } from '@/i18n'
import type { Finding } from './findings'
import { hideNotice, notify } from './notify'
import { addFiles, gradeThumb, select } from './photos'
import { cropChanged, curAn, getView, paint, refreshPanels, render } from './renderer'
import { closeSheet, save, saveAll } from './save'
import { bump, cur, prefs, state } from './store'
import type { CropTile, Photo, Tab } from './store'

/* Every edit ends here: the panels follow the photo, and the photo is drawn again at full quality. */
function afterEdit(): void { bump(); render(false) }

const levelFix = (ph: Photo): Fix | undefined => ph.base?.fixes.find((f) => f.id === 'level')

/* each slider shows fixes + style + your own change, so a style demonstrates itself */
export function sliderValue(ph: Photo, k: ParamKey): number {
  return Math.round(ph.adjust[k] + (isSplit(k) ? 0 : layers(ph).add[k]))
}

function setTab(t: Tab): void {
  if (state.tab === t) return
  state.tab = t
  const v = getView()
  if (v) v.style.cursor = 'default'
  bump(); render(false)
}

function toggleFinding(row: Pick<Finding, 'fix' | 'look' | 'on'>): void {
  const ph = cur()
  if (!ph || !ph.base) return
  if (row.look) ph.look = row.on ? 'none' : row.look
  else if (!row.fix) return
  else if (row.fix.id === 'level') { ph.angle = row.on ? 0 : (row.fix.angle as number); ph.subj = null }
  else { ph.fix[row.fix.id] = !row.on; resize(ph) }
  afterEdit()
}

/* Fix all while any recommended fix is off; otherwise Undo all */
function fixAll(): void {
  const ph = cur()
  if (!ph || !ph.base) return
  setFixes(ph, ph.base.fixes.some((f) => needsFix(ph, f)))
  afterEdit()
}

function fixEvery(): void {
  let n = 0
  for (const o of state.photos) if (o.base && o.base.fixes.some((f) => needsFix(o, f))) { setFixes(o, true); if (o !== cur()) gradeThumb(o); n++ }
  notify(n ? tr(state.lang, 't.fixedN', { n }) : tr(state.lang, 'lead.none'), 3000)
  afterEdit()
}

function resetPhoto(): void {
  const ph = cur()
  if (!ph || !ph.base) return
  applyDefaults(ph)
  refreshPanels(); render(false)
}

function resetColor(): void {
  const ph = cur()
  if (!ph) return
  ph.adjust = { ...DEF }; ph.look = 'none'; ph.lookAmt = LOOK_AMT
  afterEdit()
}

/* a horizon that was levelled by the fix stays levelled: that switch lives in Diagnose */
function resetCrop(): void {
  const ph = cur()
  if (!ph) return
  const f = levelFix(ph)
  ph.angle = f && ph.angle === f.angle ? f.angle : 0
  ph.crop = { ...FULL }; ph.aspect = 'free'; ph.subj = null
  afterEdit()
}

function levelHorizon(): void {
  const ph = cur()
  if (!ph) return
  const f = levelFix(ph)
  if (!f) { notify(tr(state.lang, ph.base && ph.base.m.horizon.found ? 't.level' : 't.noHorizon')); return }
  if (ph.angle === f.angle) { notify(tr(state.lang, 't.level')); return }
  ph.angle = f.angle as number; ph.subj = null
  afterEdit()
}

function setLook(id: LookId): void {
  const ph = cur()
  if (!ph) return
  ph.look = id
  afterEdit()
}

function setLookAmt(v: number): void {
  const ph = cur()
  if (!ph) return
  ph.lookAmt = v
  bump('adjust'); render(true)
}

/* total is what the slider shows; only the user's own part is stored */
function setParam(k: ParamKey, total: number): void {
  const ph = cur()
  if (!ph) return
  ph.adjust[k] = total - (isSplit(k) ? 0 : layers(ph).add[k])
  bump('adjust'); render(true)
}

function resetParam(k: ParamKey): void {
  const ph = cur()
  if (!ph) return
  ph.adjust[k] = DEF[k]
  afterEdit()
}

/* a marked subject belongs to the frame it was marked on, so a new angle clears it */
function setAngle(v: number): void {
  const ph = cur()
  if (!ph) return
  ph.angle = clamp(Math.round(v * 10) / 10, -15, 15); ph.subj = null
  bump('adjust'); render(true)
}

function resetAngle(): void {
  const ph = cur()
  if (!ph) return
  ph.angle = 0
  afterEdit()
}

function setAspect(k: AspectKey): void {
  const ph = cur()
  if (!ph) return
  ph.aspect = k
  if (k === 'orig') ph.crop = { ...FULL }
  else if (k !== 'free') {
    const an = curAn(ph), rN = ratioN(ph) as number
    if (an) ph.crop = cropFor(an, ph, k)
    else { const w = rN >= 1 ? 1 : rN, h = rN >= 1 ? 1 / rN : 1; ph.crop = { x: clamp(ph.crop.x + ph.crop.w / 2 - w / 2, 0, 1 - w), y: clamp(ph.crop.y + ph.crop.h / 2 - h / 2, 0, 1 - h), w, h } }
  }
  cropChanged()
  if (state.tab !== 'crop') render(false)
}

function pickCrop(s: Pick<CropTile, 'aspect' | 'rect'>): void {
  const ph = cur()
  if (!ph) return
  ph.aspect = s.aspect; ph.crop = { ...s.rect }
  cropChanged()
}

/* choosing the spiral while it is already chosen turns it a quarter */
function setOverlay(k: OverlayKey): void {
  if (k === 'spiral' && state.overlay === 'spiral') state.spiral = (state.spiral + 1) % 4
  state.overlay = k
  paint(); bump()
}

function applyColorToAll(): void {
  const ph = cur()
  if (!ph) return
  let n = 0
  for (const o of state.photos) if (o !== ph) { o.adjust = { ...ph.adjust }; o.look = ph.look; o.lookAmt = ph.lookAmt; gradeThumb(o); n++ }
  notify(tr(state.lang, 't.synced', { n }), 3000)
  bump()
}

function setCompare(v: boolean): void {
  if (state.compare === v) return
  state.compare = v
  paint(); bump()
}

function setSplitOpen(v: boolean): void {
  state.splitOpen = v
  bump()
}

export function applyLang(): void {
  document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en'
  document.title = tr(state.lang, 'title')
}

function toggleLang(): void {
  state.lang = state.lang === 'zh' ? 'en' : 'zh'
  prefs.set('sl-lang', state.lang)
  applyLang()
  hideNotice() // it was written in the other language
  bump()
}

const systemDark = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches

/* the theme follows the system until the button is used; after that the choice is remembered */
export function applyTheme(): void {
  state.dark = state.themeChoice ? state.themeChoice === 'dark' : systemDark()
  document.documentElement.classList.toggle('dark', state.dark)
  /* the browser's bars follow the header's paper once a theme has been chosen; until then the media queries in index.html do */
  if (state.themeChoice) for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name=theme-color]')) m.content = state.dark ? '#1b2a50' : '#f1ece2'
}

function toggleTheme(): void {
  state.themeChoice = state.dark ? 'light' : 'dark'
  prefs.set('sl-theme', state.themeChoice)
  applyTheme()
  bump()
}

export const actions = {
  setTab, toggleFinding, fixAll, fixEvery, resetPhoto, resetColor, resetCrop, levelHorizon,
  setLook, setLookAmt, setParam, resetParam, setAngle, resetAngle, setAspect, pickCrop, setOverlay,
  applyColorToAll, setCompare, setSplitOpen, toggleLang, toggleTheme, addFiles, select, save, saveAll, closeSheet,
}
export type Actions = typeof actions
