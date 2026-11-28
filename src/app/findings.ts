import { anKeyOf, fixOn, fmtParam, needsFix, scoreCrop, signed } from '@/engine'
import type { Fix, FixId, LookId, ParamKey, PhotoState } from '@/engine'
import { tr } from '@/i18n'
import type { Key, Lang } from '@/i18n'

export type FindingKey = 'f.exposure' | 'f.levels' | 'f.highlights' | 'f.shadows' | 'f.wb' | 'f.color' | 'f.horizon' | 'f.comp' | 'f.style'
export type FindingState = 'fixed' | 'suggestion' | 'optional' | 'fine' | 'na' | 'warning'
export type FindingTag = 'tag.fixed' | 'tag.opt' | 'tag.ok' | 'tag.tip' | 'tag.on'

export interface Finding {
  title: FindingKey
  state: FindingState
  /* The marker beside the title: round = fine or done, square = worth a look, diamond = detail is being lost, gray = cannot be judged. */
  dot: 'ok' | 'tip' | 'warn' | 'na'
  tag: FindingTag | null
  msg: string
  /* What the switch does, in slider terms. Only for rows with a fix. */
  fixText: string | null
  control: 'fix' | 'look' | 'go' | null
  on: boolean
  fix?: Fix
  look?: LookId
}

export interface Findings {
  rows: Finding[]
  fixed: number
  todo: number
  lead: string
  /* Fix all while something is recommended, Undo all once every recommendation is on; null when there is nothing either way. */
  button: 'fixAll' | 'undoAll' | null
}

const pct = (v: number): string => Math.round(v * 100) + '%'

export function fixText(lang: Lang, f: Fix): string {
  if (f.id === 'level') return tr(lang, 's.rotate') + ' ' + signed(f.angle as number, 1) + '°'
  const p = f.p ?? {}
  return (Object.keys(p) as ParamKey[]).map((k) => tr(lang, ('s.' + k) as Key) + ' ' + fmtParam(k, p[k] as number)).join('　')
}

interface Raw { title: FindingKey; msg: string; fix?: Fix; look?: LookId; go?: boolean; tip?: boolean; na?: boolean; warn?: boolean }

/* What was measured, one line on why, and what each row can switch. Needs ph.base; the composition row needs a current analysis. */
export function buildFindings(ph: PhotoState, lang: Lang): Findings {
  const base = ph.base
  if (!base) return { rows: [], fixed: 0, todo: 0, lead: tr(lang, 'lead.none'), button: null }
  const m = base.m, t = m.tone, out: Raw[] = []
  const T = (k: Key, v?: Record<string, string | number>): string => tr(lang, k, v)
  const F = (...ids: FixId[]): Fix | undefined => base.fixes.find((f) => ids.includes(f.id))
  let f = F('brighten', 'darken')
  if (f) out.push({ title: 'f.exposure', fix: f, msg: T(f.id === 'brighten' ? 'm.dark' : 'm.bright', { m: pct(t.med) }) + (t.optional ? T('m.highkey') : t.night ? T('m.night') : t.dusk ? T('m.dusk') : t.backlit ? T('m.backlit') : '') })
  else out.push({ title: 'f.exposure', msg: T('m.expOk', { m: pct(t.med) }) })
  f = F('haze')
  out.push(f
    ? { title: 'f.levels', fix: f, msg: f.p?.whites || f.p?.blacks ? T(f.p.whites && f.p.blacks ? 'm.haze' : f.p.blacks ? 'm.hazeLo' : 'm.hazeHi', { lo: pct(t.lo), hi: pct(t.hi) }) : T('m.flatMid') }
    : { title: 'f.levels', msg: T('m.levelsOk') })
  f = F('highlights')
  if (f) out.push({ title: 'f.highlights', fix: f, warn: m.clipHi > 0.02, msg: m.clipHi > 0.02 ? T('m.clipped', { c: (m.clipHi * 100).toFixed(1) + '%' }) : T('m.bright2', { f: pct(t.fracHi) }) + (f.on ? '' : T('m.keyHi')) })
  f = F('shadows')
  if (f) out.push({ title: 'f.shadows', fix: f, msg: t.backlit ? T('m.backlit2') : T('m.shadows', { f: pct(t.fracLo) }) })
  f = F('castBlue', 'castYellow', 'castGreen', 'castMagenta')
  if (f) out.push({ title: 'f.wb', fix: f, msg: T('m.cast', { dir: T(('d.' + f.id) as Key) }) + (f.on ? '' : T(f.id === 'castYellow' ? 'm.warmMood' : 'm.mildCast')) })
  else out.push({ title: 'f.wb', na: !m.sunset && !m.wbEst, msg: T(m.sunset ? 'm.sunset' : m.wbEst ? 'm.wbOk' : 'm.wbNone') })
  f = F('richer', 'calmer')
  out.push(f ? { title: 'f.color', fix: f, msg: T(f.id === 'richer' ? 'm.pale' : 'm.heavy', { s: pct(m.sat) }) } : { title: 'f.color', msg: T('m.colorOk', { s: pct(m.sat) }) })
  f = F('level')
  const deg = m.horizon.deg as number
  if (f) out.push({ title: 'f.horizon', fix: f, msg: T(deg > 0 ? 'm.tiltR' : 'm.tiltL', { d: Math.abs(deg).toFixed(1) }) + (f.on ? '' : T(f.weak ? 'm.tiltWeak' : 'm.tiltBig')) })
  else out.push({ title: 'f.horizon', na: !m.horizon.found, msg: T(m.horizon.found ? 'm.level' : 'm.noHorizon') })
  if (ph.an && ph.anKey === anKeyOf(ph)) { /* composition is judged on the frame as it is now */
    const hz = ph.an.horizon, hy = hz.found ? ((hz.pos as number) - ph.crop.y) / ph.crop.h : -1, mid = Math.abs(hy - 0.5) < 0.075
    out.push({ title: 'f.comp', go: true, tip: mid, msg: mid ? T('m.midHorizon') : T('m.score', { n: Math.round(scoreCrop(ph.an, ph.crop).score * 100) }) })
  }
  out.push({ title: 'f.style', look: base.look, msg: T(('m.look.' + m.why) as Key, { a: pct(m.hues.aqua), w: pct(m.hues.warm), g: pct(m.hues.green) }) + T('m.try', { name: T(('lk.' + base.look) as Key) }) })

  let fixed = 0, todo = 0
  const rows = out.map((r): Finding => {
    const sw = !!(r.fix || r.look), on = r.fix ? fixOn(ph, r.fix) : r.look ? ph.look === r.look : false
    const needs = !!r.fix && needsFix(ph, r.fix)
    if (r.fix && on) fixed++; else if (needs) todo++
    const tag: FindingTag | null = r.fix ? (on ? 'tag.fixed' : needs ? 'tag.tip' : 'tag.opt') : r.look ? (on ? 'tag.on' : 'tag.opt') : r.tip ? 'tag.tip' : r.go || r.na ? null : 'tag.ok'
    const dot: Finding['dot'] = sw ? (on ? 'ok' : r.warn ? 'warn' : 'tip') : r.tip ? 'tip' : r.na ? 'na' : 'ok'
    const state: FindingState = sw
      ? (on ? 'fixed' : r.warn ? 'warning' : needs ? 'suggestion' : 'optional')
      : r.tip ? 'suggestion' : r.na ? 'na' : 'fine'
    return {
      title: r.title, state, dot, tag, msg: r.msg, fixText: r.fix ? fixText(lang, r.fix) : null,
      control: r.fix ? 'fix' : r.look ? 'look' : r.go ? 'go' : null, on, fix: r.fix, look: r.look,
    }
  })
  const lead = todo ? T(todo === 1 ? 'lead.todo1' : 'lead.todo', { n: todo }) : T(fixed ? 'lead.n' : 'lead.none', { n: fixed })
  return { rows, fixed, todo, lead, button: todo ? 'fixAll' : fixed ? 'undoAll' : null }
}
