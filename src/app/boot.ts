import { PHONE_PX, setMaxPx } from '@/engine'
import { detectLang } from '@/i18n'
import { actions, applyLang, applyTheme } from './actions'
import type { Actions } from './actions'
import { loadSample } from './photos'
import { initSave } from './save'
import { bump, prefs, state } from './store'
import type { AppState } from './store'

declare global {
  interface Window { __secondLook?: { state: AppState; actions: Actions } }
}

let booted = false
export function boot(): void {
  if (booted) return
  booted = true
  const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null
  /* phones (iOS Safari above all) refuse canvases beyond about 16 megapixels */
  if (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) setMaxPx(PHONE_PX)

  state.lang = detectLang(prefs.get('sl-lang'), navigator.language)
  applyLang()
  const saved = prefs.get('sl-theme')
  state.themeChoice = saved === 'dark' || saved === 'light' ? saved : null
  applyTheme()
  mq?.addEventListener('change', () => { applyTheme(); bump() })

  initSave()
  window.addEventListener('blur', () => actions.setCompare(false))
  window.__secondLook = { state, actions }
  void loadSample()
}
