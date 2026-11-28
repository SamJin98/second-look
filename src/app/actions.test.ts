import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEF, FULL, LOOKS, LOOK_AMT, anKeyOf, cropFor, finalParams, layers, needsFix } from '@/engine'
import type { Fix, ParamKey } from '@/engine'
import { actions, sliderValue } from './actions'
import { buildFindings } from './findings'
import { fakePhoto } from './fixtures'
import { setNotifier } from './notify'
import { cur, snapshot, state } from './store'
import type { Photo } from './store'

let notices: string[] = []
const fix = (ph: Photo, id: Fix['id']): Fix => ph.base!.fixes.find((f) => f.id === id)!
const row = (ph: Photo, title: string) => buildFindings(ph, 'en').rows.find((r) => r.title === title)!
function open(...photos: Photo[]): Photo {
  state.photos = photos; state.cur = 0
  return photos[0]
}

beforeEach(() => {
  Object.assign(state, { photos: [], cur: -1, tab: 'diag', compare: false, overlay: 'thirds', spiral: 0, lang: 'en', dark: false, themeChoice: null, crops: [], meters: [], splitOpen: false })
  notices = []
  setNotifier({ show: (m) => { notices.push(m) }, hide: () => { notices.push('(hidden)') }, say: () => {} })
})
afterEach(() => setNotifier(null))

describe('nothing is corrected until the user asks', () => {
  it('a fresh photo renders exactly as it was shot', () => {
    const ph = open(fakePhoto('dullLake'))
    expect(ph.fix).toEqual({})
    expect(ph.angle).toBe(0)
    expect(ph.look).toBe('none')
    const P = finalParams(ph)
    for (const k in DEF) expect(P[k as ParamKey], k).toBe(DEF[k as ParamKey])
    expect(ph.base!.fixes.some((f) => needsFix(ph, f))).toBe(true)
  })
})

describe('fix switches', () => {
  it('Fix all switches on every recommended fix, then Undo all switches every fix off', () => {
    const ph = open(fakePhoto('dullLake')), v = snapshot()
    actions.fixAll()
    expect(snapshot()).toBeGreaterThan(v)
    expect(ph.fix).toMatchObject({ brighten: true, haze: true })
    expect(ph.angle).toBe(fix(ph, 'level').angle)
    expect(ph.base!.fixes.some((f) => needsFix(ph, f))).toBe(false)
    actions.fixAll()
    expect(ph.fix).toEqual({})
    expect(ph.angle).toBe(0)
  })
  it('leaves optional fixes out of Fix all, but their own switch still works', () => {
    const ph = open(fakePhoto('brightSand'))
    expect(fix(ph, 'darken').on).toBe(false)
    actions.fixAll()
    expect(ph.fix.darken).toBeFalsy()
    actions.toggleFinding(row(ph, 'f.exposure'))
    expect(ph.fix.darken).toBe(true)
    expect(sliderValue(ph, 'exposure')).toBe(fix(ph, 'darken').p!.exposure)
    actions.fixAll() // still something recommended? no: this is Undo all, and it clears the optional one too
    expect(ph.fix).toEqual({})
  })
  it('re-sizes the tone fixes for the switches that are on', () => {
    let resized = 0
    for (const scene of ['dimHaze', 'dullLake', 'sunset', 'brightSand'] as const) {
      const ph = open(fakePhoto(scene))
      const tone = (): string => JSON.stringify(ph.base!.fixes.filter((f) => f.id === 'haze' || f.id === 'highlights' || f.id === 'shadows').map((f) => [f.id, f.p]))
      const before = tone()
      actions.toggleFinding(row(ph, 'f.exposure'))
      expect(ph.fix.brighten || ph.fix.darken).toBe(true)
      if (tone() !== before) resized++ // sized for the photo as it stands now
      actions.toggleFinding(row(ph, 'f.exposure'))
      expect(tone()).toBe(before)
    }
    expect(resized).toBeGreaterThan(0)
  })
  it('the horizon switch sets the angle and clears a marked subject', () => {
    const ph = open(fakePhoto('dullLake'))
    ph.subj = { x: 0.3, y: 0.3 }
    actions.toggleFinding(row(ph, 'f.horizon'))
    expect(ph.angle).toBe(-3)
    expect(ph.subj).toBeNull()
    expect(row(ph, 'f.horizon').on).toBe(true)
    actions.toggleFinding(row(ph, 'f.horizon'))
    expect(ph.angle).toBe(0)
  })
  it('the style switch applies the suggested style and takes it off again', () => {
    const ph = open(fakePhoto('dullLake'))
    actions.toggleFinding(row(ph, 'f.style'))
    expect(ph.look).toBe(ph.base!.look)
    actions.toggleFinding(row(ph, 'f.style'))
    expect(ph.look).toBe('none')
  })
  it('Fix every photo fixes the ones that need it and says how many', () => {
    const a = open(fakePhoto('dullLake'), fakePhoto('sunset'), fakePhoto('black'))
    actions.fixEvery()
    expect(notices).toEqual(['Fixed 2 photos'])
    expect(a.fix.brighten).toBe(true)
    expect(state.photos[1].fix.brighten).toBe(true)
    expect(state.photos[2].fix).toEqual({})
    actions.fixEvery()
    expect(notices[1]).toBe('Nothing to fix')
  })
})

describe('sliders show the total of fixes, style and your own change', () => {
  it('a style moves the sliders, scaled by its strength', () => {
    const ph = open(fakePhoto('dullLake'))
    actions.setLook('film')
    const film = LOOKS.find((l) => l.id === 'film')!.p
    expect(sliderValue(ph, 'fade')).toBe(Math.round(film.fade! * LOOK_AMT / 100))
    expect(sliderValue(ph, 'contrast')).toBe(Math.round(film.contrast! * 0.7))
    actions.setLookAmt(100)
    expect(sliderValue(ph, 'fade')).toBe(film.fade)
    expect(ph.adjust).toEqual(DEF) // the style is not written into the user's own part
  })
  it('stores only the user’s part when a slider is moved, and a reset clears only that part', () => {
    const ph = open(fakePhoto('dullLake'))
    actions.fixAll()
    actions.setLook('clear')
    const add = layers(ph).add.exposure, shown = sliderValue(ph, 'exposure')
    expect(add).toBeGreaterThan(0)
    actions.setParam('exposure', shown + 10)
    expect(ph.adjust.exposure).toBeCloseTo(shown + 10 - add, 10)
    expect(sliderValue(ph, 'exposure')).toBe(shown + 10)
    actions.resetParam('exposure')
    expect(ph.adjust.exposure).toBe(0)
    expect(sliderValue(ph, 'exposure')).toBe(shown)
  })
  it('split toning sliders are the user’s own tint; a style adds its tints beside them', () => {
    const ph = open(fakePhoto('dullLake'))
    actions.setLook('tealorange')
    expect(sliderValue(ph, 'shHue')).toBe(DEF.shHue)
    expect(sliderValue(ph, 'shAmt')).toBe(0)
    actions.setParam('shAmt', 30)
    expect(ph.adjust.shAmt).toBe(30)
    expect(finalParams(ph).shT).toEqual([[210, 30], [190, 24 * 0.7]])
    actions.resetParam('shHue')
    expect(ph.adjust.shHue).toBe(DEF.shHue)
  })
  it('Mono is black and white at any strength', () => {
    const ph = open(fakePhoto('clearDay'))
    actions.setLook('bw')
    for (const amt of [1, 35, 70, 100]) {
      actions.setLookAmt(amt)
      expect(sliderValue(ph, 'saturation')).toBe(-100)
      expect(finalParams(ph).saturation).toBe(-100)
    }
    actions.setLookAmt(0)
    expect(sliderValue(ph, 'saturation')).toBe(0)
  })
  it('Reset color clears the style and the sliders, not the fixes or the crop', () => {
    const ph = open(fakePhoto('dullLake'))
    actions.fixAll(); actions.setLook('film'); actions.setLookAmt(40); actions.setParam('vignette', 30); actions.setAspect('1:1')
    const fixes = { ...ph.fix }, crop = { ...ph.crop }
    actions.resetColor()
    expect(ph).toMatchObject({ look: 'none', lookAmt: LOOK_AMT, adjust: DEF, fix: fixes, crop, aspect: '1:1' })
  })
  it('Apply color to all copies style, strength and sliders to the other photos', () => {
    const a = open(fakePhoto('dullLake'), fakePhoto('sunset'), fakePhoto('gray'))
    actions.setLook('golden'); actions.setLookAmt(55); actions.setParam('clarity', 20)
    actions.fixAll()
    actions.applyColorToAll()
    for (const o of state.photos.slice(1)) {
      expect(o).toMatchObject({ look: 'golden', lookAmt: 55, adjust: a.adjust })
      expect(o.adjust).not.toBe(a.adjust)
      expect(o.fix).toEqual({}) // fixes belong to each photo
    }
    expect(notices).toEqual(['Applied to 2 more'])
  })
})

describe('crop and straighten', () => {
  it('straighten keeps one decimal, stays within 15 degrees and clears a marked subject', () => {
    const ph = open(fakePhoto('dullLake'))
    ph.subj = { x: 0.4, y: 0.4 }
    actions.setAngle(0.30000000000000004)
    expect(ph.angle).toBe(0.3)
    expect(ph.subj).toBeNull()
    actions.setAngle(99)
    expect(ph.angle).toBe(15)
    actions.resetAngle()
    expect(ph.angle).toBe(0)
  })
  it('Level the horizon uses the measured angle, and says so when there is nothing to do', () => {
    const ph = open(fakePhoto('dullLake'))
    actions.levelHorizon()
    expect(ph.angle).toBe(-3)
    actions.levelHorizon()
    expect(notices).toEqual(['Already level'])
    open(fakePhoto('black'))
    actions.levelHorizon()
    expect(notices[1]).toBe('No clear horizon found; drag the slider instead')
  })
  it('a shape chip builds the suggested crop of that shape while the analysis is current', () => {
    const ph = open(fakePhoto('dullLake'))
    for (const k of ['1:1', '4:5', '3:4', '3:2', '16:9', '9:16'] as const) {
      actions.setAspect(k)
      expect(ph.aspect).toBe(k)
      expect(ph.crop).toEqual(cropFor(ph.an!, ph, k))
      const [a, b] = k.split(':').map(Number)
      expect((ph.crop.w * ph.w) / (ph.crop.h * ph.h)).toBeCloseTo(a / b, 6)
    }
    actions.setAspect('orig')
    expect(ph.crop).toEqual(FULL)
    ph.crop = { x: 0.1, y: 0.1, w: 0.5, h: 0.5 }
    actions.setAspect('free')
    expect(ph.crop).toEqual({ x: 0.1, y: 0.1, w: 0.5, h: 0.5 })
  })
  it('without a current analysis the shape is cut around the middle of the crop as it is', () => {
    const ph = open(fakePhoto('dullLake'))
    ph.angle = 2 // the analysis was made at 0 degrees
    expect(ph.anKey).not.toBe(anKeyOf(ph))
    actions.setAspect('1:1')
    const rN = ph.h / ph.w
    expect(ph.crop.w).toBeCloseTo(rN, 10)
    expect(ph.crop.h).toBe(1)
    expect(ph.crop.x + ph.crop.w / 2).toBeCloseTo(0.5, 10)
  })
  it('picking a suggested crop takes its shape and rectangle; the meters follow', () => {
    const ph = open(fakePhoto('dullLake')), s = ph.an!.crops[2]
    actions.pickCrop(s)
    expect(ph.aspect).toBe(s.aspect)
    expect(ph.crop).toEqual(s.rect)
    expect(ph.crop).not.toBe(s.rect)
    expect(state.meters.map((m) => m.key)).toEqual(['mt.all', 'mt.subject', 'mt.keep', 'mt.clean', 'mt.horizon'])
    for (const m of state.meters) if (m.value !== null) { expect(m.value).toBeGreaterThanOrEqual(0); expect(m.value).toBeLessThanOrEqual(1) }
  })
  it('Reset crop keeps a horizon the fix levelled and drops one set by hand', () => {
    const ph = open(fakePhoto('dullLake'))
    actions.levelHorizon(); actions.setAspect('1:1'); ph.subj = { x: 0.5, y: 0.5 }
    actions.resetCrop()
    expect(ph).toMatchObject({ angle: -3, crop: FULL, aspect: 'free', subj: null })
    actions.setAngle(4)
    actions.resetCrop()
    expect(ph.angle).toBe(0)
  })
  it('Reset photo puts everything back, including the fixes', () => {
    const ph = open(fakePhoto('dullLake'))
    actions.fixAll(); actions.setLook('film'); actions.setParam('fade', 60); actions.setAspect('16:9'); ph.subj = { x: 0.2, y: 0.2 }
    actions.resetPhoto()
    expect(ph).toMatchObject({ fix: {}, angle: 0, look: 'none', lookAmt: LOOK_AMT, adjust: DEF, crop: FULL, aspect: 'free', subj: null })
  })
  it('choosing the spiral again turns it a quarter each time', () => {
    actions.setOverlay('spiral')
    expect([state.overlay, state.spiral]).toEqual(['spiral', 0])
    actions.setOverlay('spiral'); actions.setOverlay('spiral')
    expect(state.spiral).toBe(2)
    actions.setOverlay('thirds'); actions.setOverlay('spiral')
    expect(state.spiral).toBe(2) // coming back does not turn it
    actions.setOverlay('spiral'); actions.setOverlay('spiral')
    expect(state.spiral).toBe(0)
  })
})

describe('session', () => {
  it('does nothing without a photo', () => {
    expect(cur()).toBeUndefined()
    for (const run of [actions.fixAll, actions.fixEvery, actions.resetPhoto, actions.resetColor, actions.resetCrop, actions.levelHorizon, actions.resetAngle, actions.applyColorToAll]) expect(run).not.toThrow()
    expect(() => { actions.setLook('film'); actions.setParam('fade', 3); actions.setAngle(2); actions.setAspect('1:1'); actions.setLookAmt(5) }).not.toThrow()
  })
  it('switches tab, compare and the split toning fold, and notifies only on a change', () => {
    open(fakePhoto('gray'))
    let v = snapshot()
    actions.setTab('crop'); expect(state.tab).toBe('crop'); expect(snapshot()).toBeGreaterThan(v)
    v = snapshot(); actions.setTab('crop'); expect(snapshot()).toBe(v)
    actions.setCompare(true); expect(state.compare).toBe(true)
    v = snapshot(); actions.setCompare(true); expect(snapshot()).toBe(v)
    actions.setSplitOpen(true); expect(state.splitOpen).toBe(true)
  })
  it('language and theme flip, are remembered under the original keys, and the page follows', () => {
    const saved = new Map<string, string>(), cls = new Set<string>()
    const g = globalThis as Record<string, unknown>
    g.localStorage = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => { saved.set(k, v) } }
    const bars = [{ content: '' }, { content: '' }]
    g.document = { title: '', querySelectorAll: () => bars, documentElement: { lang: '', classList: { toggle: (c: string, on: boolean) => { if (on) cls.add(c); else cls.delete(c) } } } }
    const doc = g.document as { title: string; documentElement: { lang: string } }
    try {
      actions.toggleLang()
      expect(state.lang).toBe('zh')
      expect(saved.get('sl-lang')).toBe('zh')
      expect(doc.documentElement.lang).toBe('zh-CN')
      expect(doc.title).toBe('第二眼 · Second Look')
      expect(notices).toEqual(['(hidden)']) // a message in the other language goes away
      actions.toggleLang()
      expect([state.lang, saved.get('sl-lang'), doc.documentElement.lang, doc.title]).toEqual(['en', 'en', 'en', 'Second Look'])
      actions.toggleTheme()
      expect([state.dark, state.themeChoice, saved.get('sl-theme'), cls.has('dark')]).toEqual([true, 'dark', 'dark', true])
      expect(bars.map((b) => b.content)).toEqual(['#121a2e', '#121a2e']) // the browser's bars take the night ground
      actions.toggleTheme()
      expect([state.dark, state.themeChoice, saved.get('sl-theme'), cls.has('dark')]).toEqual([false, 'light', 'light', false])
      expect(bars.map((b) => b.content)).toEqual(['#e2d9c8', '#e2d9c8'])
    } finally { delete g.localStorage; delete g.document }
  })
})
