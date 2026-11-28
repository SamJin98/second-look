/* End-to-end smoke test: builds the app, serves it with `vite preview` and drives it in headless Chromium.
   Run with `npm run e2e` (or `node e2e/smoke.mjs --no-build` to reuse dist/). Exits 1 when a check fails. */
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SAMPLE = resolve(root, 'public/sample.jpg')

let failed = 0, passed = 0
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`  ok  ${name}`) }
  else { failed++; console.log(`FAIL  ${name}${detail ? '\n      ' + detail : ''}`) }
}
const eq = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)

if (!process.argv.includes('--no-build')) {
  console.log('building…')
  const b = spawnSync('npm', ['run', 'build'], { cwd: root, encoding: 'utf8' })
  if (b.status !== 0) { console.log(b.stdout + b.stderr); process.exit(1) }
}
const preview = spawn(process.execPath, [resolve(root, 'node_modules/vite/bin/vite.js'), 'preview', '--port', '4319', '--strictPort'], { cwd: root })
const base = await new Promise((res, rej) => {
  let out = ''
  const t = setTimeout(() => rej(new Error('vite preview did not start:\n' + out)), 20000)
  const on = (d) => { out += d; const m = /http:\/\/localhost:\d+\//.exec(out.replace(/\x1b\[[0-9;]*m/g, '')); if (m) { clearTimeout(t); res(m[0]) } }
  preview.stdout.on('data', on); preview.stderr.on('data', on)
  preview.on('exit', (c) => rej(new Error('vite preview exited with ' + c + '\n' + out)))
})

const browser = await chromium.launch()
const errors = []
async function open(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'en-US', colorScheme: 'light', acceptDownloads: true, ...opts })
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push('uncaught: ' + e.message))
  await page.goto(base)
  await page.waitForFunction(() => window.__secondLook?.state.photos[0]?.base && document.querySelector('[data-k="f.exposure"]'), null, { timeout: 15000 })
  await settle(page)
  return page
}
/* the photo is drawn on the next frame and analysed a moment after it rests */
const settle = (page, ms = 350) => page.waitForTimeout(ms)
const view = (page) => page.getByTestId('view')
const shot = async (page) => createHash('sha1').update(await view(page).evaluate((c) => c.toDataURL())).digest('hex')
const tab = async (page, name) => { await page.getByRole('tab', { name, exact: true }).click(); await settle(page) }
const st = (page, fn, arg) => page.evaluate(fn, arg)
const photo = (page) => st(page, () => { const p = window.__secondLook.state.photos[window.__secondLook.state.cur]; return { fix: { ...p.fix }, angle: p.angle, look: p.look, lookAmt: p.lookAmt, aspect: p.aspect, crop: { ...p.crop }, w: p.w, h: p.h, adjust: { ...p.adjust }, subj: p.subj } })
const sizes = async (page) => { const m = /(\d+)×(\d+) → (\d+)×(\d+)/.exec(await page.getByTestId('sizes').textContent()); return m.slice(1).map(Number) }
const sliders = (page) => st(page, () => Object.fromEntries([...document.querySelectorAll('[data-param]')].map((s) => [s.dataset.param, +s.querySelector('input[type=range]').value])))
function jpegSize(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null
  for (let i = 2; i < buf.length;) {
    if (buf[i] !== 0xff) return null
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2)
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)]
    i += 2 + len
  }
  return null
}
async function download(page, click) {
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), click()])
  return { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) }
}
/* every piece of text a person can see or hear on the page: text nodes of visible elements, names, titles */
const texts = (page) => st(page, () => {
  const out = []
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const e = n.parentElement, s = n.textContent.trim()
    if (s && e.checkVisibility() && !e.closest('script, style, [data-ui-sdk-announcer]')) out.push(s) // the announcer keeps the last message it read out
  }
  for (const e of document.querySelectorAll('[aria-label], [title]')) out.push(e.getAttribute('aria-label') || e.getAttribute('title'))
  out.push(document.title)
  return out
})

try {
  /* ---------- the sample and the Diagnose tab ---------- */
  console.log('sample and Diagnose')
  let page = await open()
  eq('the page opens on one photo, the sample', await st(page, () => window.__secondLook.state.photos.map((p) => [p.sample, p.w, p.h])), [[true, 2048, 1536]])
  check('the sample thumbnail carries its tag and credit', (await page.locator('section [aria-current="true"]').getAttribute('aria-label')).startsWith('Sample: Moraine Lake') && (await page.locator('section [aria-current="true"]').textContent()) === 'Sample')
  const rows = await st(page, () => [...document.querySelectorAll('[data-k^="f."]')].map((r) => [r.dataset.k, r.dataset.state]))
  const suggested = rows.filter((r) => r[1] === 'suggestion').map((r) => r[0])
  check('Diagnose lists suggestions', suggested.length >= 3 && suggested.includes('f.exposure') && suggested.includes('f.levels'), JSON.stringify(rows))
  eq('the lead line counts them', await page.getByTestId('lead').textContent(), `${suggested.length} things to improve`)
  eq('nothing is corrected until asked', (await photo(page)).fix, {})
  check('every switch starts off', await st(page, () => [...document.querySelectorAll('[role=switch]')].every((s) => s.getAttribute('aria-checked') === 'false')))
  eq('the header states the size', await sizes(page), [2048, 1536, 2048, 1536])
  eq('html lang and title follow the language', await st(page, () => [document.documentElement.lang, document.title]), ['en', 'Second Look'])

  /* ---------- Fix all and Undo all ---------- */
  console.log('Fix all / Undo all')
  const before = await shot(page)
  await page.getByRole('button', { name: 'Fix all', exact: true }).click(); await settle(page)
  const fixed = await shot(page), ph1 = await photo(page)
  check('Fix all changes the photo', fixed !== before)
  check('Fix all switches the recommended fixes on', ph1.fix.brighten && ph1.fix.haze && ph1.fix.castBlue, JSON.stringify(ph1.fix))
  eq('the style stays optional', ph1.look, 'none')
  check('the lead line says how many were fixed', /^\d+ fixed$/.test(await page.getByTestId('lead').textContent()))
  await page.getByRole('button', { name: 'Undo all', exact: true }).click(); await settle(page)
  eq('Undo all switches every fix off', (await photo(page)).fix, {})
  check('Undo all restores the photo', (await shot(page)) === before)

  /* ---------- a look moves the sliders ---------- */
  console.log('Color')
  await tab(page, 'Color')
  const s0 = await sliders(page)
  check('sliders rest at zero and strength is disabled for Natural', s0.contrast === 0 && s0.fade === 0 && await page.locator('[data-param=lookAmt]').evaluate((e) => e.hasAttribute('data-disabled')))
  eq('nine styles, Natural first and the recommended one second with a star', await st(page, () => { const t = [...document.querySelectorAll('[data-slot=toggle][data-k]')]; return [t.length, t[0].dataset.k, t[1].dataset.k === window.__secondLook.state.photos[0].base.look, t.filter((b) => b.textContent.includes('★')).length] }), [9, 'none', true, 1])
  await page.getByRole('button', { name: 'Film', exact: true }).click(); await settle(page)
  const s1 = await sliders(page)
  eq('choosing Film moves the sliders to 70% of the style', [s1.fade, s1.contrast, s1.saturation, s1.highlights], [28, -6, -8, -13])
  check('the photo changed with the style', (await shot(page)) !== before)
  eq('the user\'s own part stays empty', (await photo(page)).adjust.fade, 0)
  await page.locator('[data-param=fade] input[type=range]').focus()
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight')
  eq('arrow keys move a slider; it shows the total', [(await sliders(page)).fade, (await photo(page)).adjust.fade], [33, 5])
  await page.locator('[data-param=fade]').dblclick(); await settle(page)
  eq('a double click resets the user\'s part', [(await sliders(page)).fade, (await photo(page)).adjust.fade], [28, 0])
  await page.getByRole('button', { name: 'Mono', exact: true }).click()
  await page.locator('[data-param=lookAmt] input[type=range]').focus(); await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight')
  eq('Mono is black and white at any strength', [(await photo(page)).lookAmt, (await sliders(page)).saturation], [1, -100])
  await page.getByRole('button', { name: 'Reset color', exact: true }).click(); await settle(page)
  check('Reset color brings the photo back', (await shot(page)) === before)

  /* ---------- crop shapes ---------- */
  console.log('Crop')
  await tab(page, 'Crop')
  check('the hold-for-original button is hidden in the Crop tab', !(await page.getByRole('button', { name: 'Hold for original' }).isVisible()))
  for (const [chip, ratio] of [['1:1', 1], ['4:5', 4 / 5], ['3:4', 3 / 4], ['3:2', 3 / 2], ['16:9', 16 / 9], ['9:16', 9 / 16]]) {
    await page.getByRole('radio', { name: chip, exact: true }).click(); await settle(page, 150)
    const [, , w, h] = await sizes(page), p = await photo(page)
    check(`${chip} gives a ${chip} crop (${w}×${h})`, p.aspect === chip && Math.abs(w / h - ratio) < 2 / Math.min(w, h) + 1e-3 && await page.getByRole('radio', { name: chip, exact: true }).getAttribute('aria-checked') === 'true', `${w / h} vs ${ratio}`)
  }
  await page.getByRole('radio', { name: 'Original', exact: true }).click(); await settle(page, 150)
  eq('Original is the whole photo', await sizes(page), [2048, 1536, 2048, 1536])
  await settle(page)
  eq('exactly one suggested crop is shown as selected', await st(page, () => [...document.querySelectorAll('[data-testid=crops] [data-slot=toggle]')].map((b) => b.getAttribute('aria-pressed') === 'true' ? b.textContent : '').filter(Boolean)), ['Full'])
  eq('six suggested crops and five framing meters', await st(page, () => [document.querySelectorAll('[data-testid=crops] canvas').length, document.querySelectorAll('[role=meter]').length]), [6, 5])
  await page.getByRole('radio', { name: 'Golden spiral', exact: true }).click()
  await page.getByRole('radio', { name: 'Golden spiral', exact: true }).click()
  eq('choosing the spiral again turns it', await st(page, () => [window.__secondLook.state.overlay, window.__secondLook.state.spiral]), ['spiral', 1])
  /* a tap marks the subject; a new angle clears it */
  const vb = await view(page).boundingBox()
  await page.mouse.click(vb.x + vb.width * 0.3, vb.y + vb.height * 0.35); await settle(page)
  check('a tap on the photo marks the subject', (await photo(page)).subj !== null)
  await page.locator('[data-param=angle] input[type=range]').focus()
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight')
  await settle(page)
  const turned = await photo(page)
  eq('straighten moves by a tenth of a degree and clears the marked subject', [turned.angle, turned.subj], [0.5, null])
  await page.getByRole('button', { name: 'Reset crop', exact: true }).click(); await settle(page)

  /* ---------- keyboard: tabs, switches, crop box ---------- */
  console.log('keyboard')
  await page.getByRole('tab', { selected: true }).focus()
  await page.keyboard.press('ArrowLeft')
  eq('ArrowLeft on the tabs selects Color', [await st(page, () => window.__secondLook.state.tab), await page.getByRole('tab', { selected: true }).textContent()], ['color', 'Color'])
  await page.keyboard.press('Home'); await settle(page)
  eq('Home selects Diagnose', await page.getByRole('tab', { selected: true }).textContent(), 'Diagnose')
  check('the Diagnose panel is the one showing', await page.getByRole('tabpanel', { name: 'Diagnose' }).isVisible() && await page.getByRole('tabpanel').count() === 1)
  const exposure = page.getByRole('switch', { name: 'Exposure', exact: true })
  await exposure.focus()
  await page.keyboard.press('Enter'); await settle(page)
  eq('Enter flips a switch, as it pressed the button the switch was on the original page', [await exposure.getAttribute('aria-checked'), (await photo(page)).fix.brighten], ['true', true])
  await page.keyboard.press('Enter'); await settle(page)
  eq('Enter again flips it back', [await exposure.getAttribute('aria-checked'), !!(await photo(page)).fix.brighten], ['false', false])
  await page.keyboard.press('Space'); await settle(page)
  eq('Space flips it, and the fix is on', [await exposure.getAttribute('aria-checked'), (await photo(page)).fix.brighten, await st(page, () => document.activeElement.getAttribute('aria-label'))], ['true', true, 'Exposure'])
  check('one fix alone changes the photo', (await shot(page)) !== before)
  await page.keyboard.press('Space'); await settle(page)
  check('Space again undoes it', (await shot(page)) === before)
  for (const name of await st(page, () => [...document.querySelectorAll('[role=switch]')].map((s) => s.getAttribute('aria-label')))) {
    const sw = page.getByRole('switch', { name, exact: true })
    await sw.focus(); await page.keyboard.press('Space')
    check(`Space turns on the ${name} switch`, await sw.getAttribute('aria-checked') === 'true')
    await page.keyboard.press('Space')
  }
  await settle(page)
  await tab(page, 'Crop')
  await page.getByRole('radio', { name: 'Free', exact: true }).click()
  eq('in the Crop tab the canvas is a named, focusable crop box', await view(page).evaluate((c) => [c.tabIndex, c.getAttribute('aria-label'), !!document.getElementById(c.getAttribute('aria-describedby'))?.textContent]), [0, 'Crop box', true])
  await view(page).focus()
  for (const k of ['Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowUp', 'ArrowRight', 'ArrowDown']) await page.keyboard.press(k)
  const kc = (await photo(page)).crop
  eq('Shift+arrows resize the crop box and arrows move it', [kc.x, kc.y, kc.w, kc.h].map((v) => +v.toFixed(3)), [0.01, 0.01, 0.98, 0.99])
  await tab(page, 'Diagnose')
  check('outside the Crop tab the canvas is not a tab stop', await view(page).evaluate((c) => c.tabIndex) === -1 && !(await view(page).getAttribute('tabindex')))
  await tab(page, 'Crop')
  await page.getByRole('button', { name: 'Reset crop', exact: true }).click(); await settle(page)
  /* Tab reaches every control, and each has a name */
  await tab(page, 'Diagnose')
  const named = () => st(page, () => { const e = document.activeElement; return e === document.body ? null : [e.getAttribute('role') || e.tagName.toLowerCase(), e.getAttribute('aria-label') || (e.getAttribute('aria-labelledby') || '').split(' ').map((i) => document.getElementById(i)?.textContent || '').join('') || e.textContent.trim()] })
  await page.locator('header button').first().focus()
  const seen = [await named()]
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab')
    const f = await named()
    if (!f || seen.some((s) => s[0] === f[0] && s[1] === f[1])) break
    seen.push(f)
  }
  check('Tab reaches every control and each has a name', seen.length >= 12 && seen.every((s) => s[1]) && ['Save', 'Hold for original', 'Diagnose', 'Fix all', 'Exposure', 'Reset photo'].every((n) => seen.some((s) => s[1] === n)), JSON.stringify(seen))
  eq('the two icon-only buttons are named by their tooltips', seen.slice(0, 2).map((s) => s[1]), ['切换到中文', 'Switch day / night'])

  /* ---------- saving ---------- */
  console.log('saving')
  await tab(page, 'Crop')
  await page.getByRole('radio', { name: '16:9', exact: true }).click(); await settle(page)
  const stated = await sizes(page)
  const one = await download(page, () => page.getByRole('button', { name: 'Save', exact: true }).click())
  eq('Save downloads a JPEG named after the photo', [one.name, one.bytes[0], one.bytes[1]], ['sample-secondlook.jpg', 0xff, 0xd8])
  eq('the JPEG has the stated size', jpegSize(one.bytes), stated.slice(2))
  check('the stated size is a 16:9 crop at full size', stated[2] === 2048 && stated[3] === 1152, stated.join(' '))
  await page.getByRole('radio', { name: 'Original', exact: true }).click()
  await tab(page, 'Diagnose')

  /* ---------- language ---------- */
  console.log('language')
  const CJK = /[㐀-鿿]/, LATIN = /[A-Za-z]{2,}/
  const enOk = (s) => s === '中' || s === '切换到中文'
  const zhOk = (s) => /^(Second Look|EN|Switch to English|第二眼 · Second Look)$/.test(s) || !LATIN.test(s.replace(/Gorgo|EV|Shift|RGB/g, ''))
  for (const t of ['Diagnose', 'Color', 'Crop']) {
    await tab(page, t)
    if (t === 'Color') { const fold = page.getByRole('button', { name: 'Split toning' }); if (await fold.getAttribute('aria-expanded') !== 'true') await fold.click() }
    const bad = (await texts(page)).filter((s) => CJK.test(s) && !enOk(s))
    check(`English: no Chinese text in ${t}`, bad.length === 0, bad.join(' | '))
  }
  await tab(page, 'Diagnose')
  await page.getByRole('button', { name: '切换到中文' }).click(); await settle(page)
  eq('the language button switches to Chinese: lang, title, storage', await st(page, () => [document.documentElement.lang, document.title, localStorage.getItem('sl-lang'), window.__secondLook.state.lang]), ['zh-CN', '第二眼 · Second Look', 'zh', 'zh'])
  for (const t of ['诊断', '调色', '裁剪']) {
    await tab(page, t)
    const bad = (await texts(page)).filter((s) => !zhOk(s))
    check(`Chinese: no English text in ${t}`, bad.length === 0, bad.join(' | '))
  }
  await tab(page, '诊断')
  check('the Chinese brand name shows beside the wordmark', await page.getByText('第二眼', { exact: true }).isVisible())

  /* ---------- day / night ---------- */
  console.log('theme')
  const bg = () => st(page, () => [document.documentElement.classList.contains('dark'), getComputedStyle(document.body).backgroundColor, getComputedStyle(document.documentElement).colorScheme])
  eq('the page starts in the light theme of the system', await bg(), [false, 'rgb(230, 216, 185)', 'light'])
  await page.getByRole('button', { name: '切换日间/夜间' }).click()
  eq('the day/night button switches to the dark theme', await bg(), [true, 'rgb(18, 26, 46)', 'dark'])
  eq('the choice is remembered', await st(page, () => localStorage.getItem('sl-theme')), 'dark')
  await page.reload(); await page.waitForFunction(() => window.__secondLook?.state.photos[0]?.base); await settle(page)
  eq('after a reload the language and theme are kept', await st(page, () => [document.documentElement.lang, document.documentElement.classList.contains('dark'), document.querySelector('[role=tab]').textContent]), ['zh-CN', true, '诊断'])
  await page.getByRole('button', { name: '切换日间/夜间' }).click()
  eq('and it switches back', (await bg())[0], false)
  await page.context().close()

  const dark = await open({ colorScheme: 'dark', locale: 'zh-CN' })
  eq('with nothing chosen the theme and language follow the system', await st(dark, () => [document.documentElement.classList.contains('dark'), document.documentElement.lang, localStorage.getItem('sl-theme'), localStorage.getItem('sl-lang')]), [true, 'zh-CN', null, null])
  await dark.context().close()

  /* ---------- several photos ---------- */
  console.log('adding photos')
  page = await open()
  check('Save all is not offered for one photo', await page.getByRole('button', { name: 'Save all' }).count() === 0)
  await page.setInputFiles('input[type=file]', [{ name: 'lake one.jpg', mimeType: 'image/jpeg', buffer: readFileSync(SAMPLE) }, { name: 'lake:two.jpg', mimeType: 'image/jpeg', buffer: readFileSync(SAMPLE) }])
  await page.waitForFunction(() => window.__secondLook.state.photos.length === 2 && window.__secondLook.state.photos.every((p) => p.base)); await settle(page, 600)
  eq('added photos replace the sample', await st(page, () => window.__secondLook.state.photos.map((p) => [p.name, p.sample])), [['lake one.jpg', false], ['lake:two.jpg', false]])
  check('with two photos, Fix every photo and Save all appear', await page.getByRole('button', { name: 'Fix every photo' }).isVisible() && await page.getByRole('button', { name: 'Save all' }).isVisible())
  await page.locator('section [aria-current]').nth(1).click(); await settle(page)
  eq('a thumbnail selects its photo', await st(page, () => [window.__secondLook.state.cur, document.querySelector('header b').textContent]), [1, 'lake:two.jpg'])
  const zip = await download(page, () => page.getByRole('button', { name: 'Save all', exact: true }).click())
  const names = [...zip.bytes.toString('latin1').matchAll(/PK\x01\x02[\s\S]{42}([^P]+?\.jpg)/g)].map((m) => m[1])
  eq('Save all downloads a zip with one JPEG per photo', [zip.name, zip.bytes.readUInt32LE(0), names], ['second-look-photos.zip', 0x04034b50, ['lake one-secondlook.jpg', 'lake_two-secondlook.jpg']])
  await page.context().close()

  /* ---------- no sample, and the phone layout ---------- */
  console.log('empty state and phone layout')
  const ctx = await browser.newContext({ viewport: { width: 400, height: 800 }, locale: 'en-US' })
  const phone = await ctx.newPage()
  phone.on('pageerror', (e) => errors.push('uncaught: ' + e.message))
  await phone.route('**/sample.jpg', (r) => r.abort())
  await phone.goto(base); await phone.waitForFunction(() => window.__secondLook?.state.empty)
  check('without the sample the stage invites photos', await phone.locator('main').getByRole('button', { name: 'Add photos' }).isVisible())
  await phone.locator('main').getByRole('button', { name: 'Add photos' }).focus(); await phone.keyboard.press('Tab'); await phone.keyboard.press('Shift+Tab')
  eq('the invitation shows a ring when focused', await st(phone, () => { const s = getComputedStyle(document.activeElement); return [document.activeElement.textContent, s.outlineStyle, s.outlineWidth] }), ['＋Add photos', 'solid', '2px'])
  await tab(phone, 'Color')
  eq('with no photo the parameter readouts are empty', await st(phone, () => [...document.querySelectorAll('[data-slot=readout]')].map((e) => e.textContent).filter(Boolean)), ['70'])
  await tab(phone, 'Diagnose')
  const [chooser] = await Promise.all([phone.waitForEvent('filechooser'), phone.locator('main').getByRole('button', { name: 'Add photos' }).click()])
  check('and opens the file picker for several images', chooser.isMultiple())
  await chooser.setFiles([{ name: 'a.jpg', mimeType: 'image/jpeg', buffer: readFileSync(SAMPLE) }])
  await phone.waitForFunction(() => window.__secondLook.state.photos[0]?.base); await settle(phone, 600)
  check('the invitation goes once a photo is there', await phone.locator('main').getByRole('button', { name: 'Add photos' }).count() === 0)
  const lay = await st(phone, () => { const m = document.querySelector('main'), a = document.querySelector('aside'); return [getComputedStyle(m).position, m.getBoundingClientRect().width, a.getBoundingClientRect().top > m.getBoundingClientRect().bottom, a.getBoundingClientRect().width] })
  eq('under 900 px it is one column with a sticky photo', lay, ['sticky', 368, true, 368])
  await st(phone, () => scrollTo(0, 600)); await settle(phone, 200)
  check('the photo stays in view while the panel scrolls', (await st(phone, () => document.querySelector('main').getBoundingClientRect().top)) === 0)
  await tab(phone, 'Color')
  await phone.getByRole('button', { name: 'Reset color', exact: true }).focus()
  let under = 0
  for (let i = 0; i < 26; i++) {
    await phone.keyboard.press('Shift+Tab')
    under += await st(phone, () => { const e = document.activeElement.closest('[data-slot=slider-thumb]') || document.activeElement; return e.getBoundingClientRect().top < document.querySelector('main').getBoundingClientRect().bottom ? 1 : 0 })
  }
  eq('tabbing backward never leaves the focused control under the sticky photo', under, 0)
  await ctx.close()
  const wide = await open()
  eq('from 900 px the panel is a 352 px column beside the photo', await st(wide, () => { const m = document.querySelector('main').getBoundingClientRect(), a = document.querySelector('aside').getBoundingClientRect(); return [a.width, a.left > m.right, Math.round(a.top) === Math.round(m.top)] }), [352, true, true])
  await wide.context().close()

  /* ---------- found in review ---------- */
  console.log('layout does not leak')
  page = await open({ viewport: { width: 1366, height: 768 } })
  for (const t of ['Diagnose', 'Color', 'Crop']) {
    await tab(page, t)
    eq(`${t}: the page is exactly as tall as a short window`, await st(page, () => [document.documentElement.scrollHeight, document.documentElement.scrollWidth]), [768, 1366])
  }
  await tab(page, 'Diagnose')
  await page.mouse.move(400, 400); await page.mouse.wheel(0, 300); await settle(page, 150)
  eq('a wheel over the photo scrolls nothing', await st(page, () => scrollY), 0)

  console.log('keyboard, as on the original page')
  await page.getByRole('button', { name: 'Open crop', exact: true }).focus()
  await page.keyboard.press('Enter'); await settle(page)
  eq('Open crop moves focus to the Crop tab', await st(page, () => [window.__secondLook.state.tab, document.activeElement.getAttribute('role'), document.activeElement.textContent]), ['crop', 'tab', 'Crop'])
  await page.keyboard.press('Tab')
  eq('and the next Tab reaches the first shape', await st(page, () => [document.activeElement.getAttribute('role'), document.activeElement.textContent]), ['radio', 'Free'])
  const spiralChip = page.getByRole('radio', { name: 'Golden spiral', exact: true })
  await spiralChip.click(); await spiralChip.focus()
  await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await page.keyboard.press('Space')
  eq('Enter and Space on the chosen spiral chip turn it', await st(page, () => [window.__secondLook.state.overlay, window.__secondLook.state.spiral]), ['spiral', 3])
  await page.getByRole('radio', { name: 'Center', exact: true }).focus(); await page.keyboard.press('Enter')
  eq('Enter on a chip that is not chosen chooses it', [await st(page, () => window.__secondLook.state.overlay), await page.getByRole('radio', { name: 'Center', exact: true }).getAttribute('aria-checked')], ['center', 'true'])
  await page.getByRole('radio', { name: '1:1', exact: true }).click(); await settle(page)
  const built = (await photo(page)).crop.x
  await view(page).focus(); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft')
  check('arrow keys moved the 1:1 crop', Math.abs((await photo(page)).crop.x - (built - 0.02)) < 1e-9)
  await settle(page)
  eq('each key on the crop box is announced with its size and place', await st(page, () => document.querySelector('[data-ui-sdk-announcer][aria-live=polite]').textContent), `Crop 1536 by 1536 pixels, at ${Math.round((built - 0.02) * 2048)}, 0`)
  eq('the focused crop box shows a ring', await view(page).evaluate((c) => [c.matches(':focus-visible'), getComputedStyle(c).outlineStyle, getComputedStyle(c).outlineWidth, getComputedStyle(c).outlineColor]), [true, 'solid', '2px', 'rgb(22, 19, 15)'])
  await page.getByRole('radio', { name: '1:1', exact: true }).focus(); await page.keyboard.press('Enter'); await settle(page)
  eq('Enter on the chosen shape builds its crop again', (await photo(page)).crop.x, built)
  await page.getByRole('button', { name: 'Reset crop', exact: true }).click(); await settle(page)
  const angle = page.locator('[data-param=angle] input[type=range]')
  await angle.focus(); await page.keyboard.press('PageUp'); await page.keyboard.press('Shift+ArrowRight')
  eq('Straighten: Page Up moves a tenth of the range and Shift leaves an arrow key at one step', (await photo(page)).angle, 3.1)
  await page.keyboard.press('PageDown'); await page.keyboard.press('Shift+ArrowLeft')
  eq('and back', (await photo(page)).angle, 0)
  await tab(page, 'Color')
  await page.locator('[data-param=exposure] input[type=range]').focus()
  for (const k of ['PageUp', 'PageUp', 'Shift+ArrowRight', 'PageDown', 'Shift+ArrowUp', 'Shift+ArrowLeft']) await page.keyboard.press(k)
  eq('a color slider: Page Up is 20 of 200, Shift+arrow is 1', (await sliders(page)).exposure, 21)
  await page.getByRole('button', { name: 'Reset color', exact: true }).click(); await settle(page)
  const natural = page.getByRole('button', { name: 'Natural', exact: true })
  await natural.focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab'); await settle(page)
  eq('keyboard focus shows on the pressed style tile', await natural.evaluate((b) => [b.getAttribute('aria-pressed'), b.matches(':focus-visible'), getComputedStyle(b.firstElementChild).outlineColor]), ['true', true, 'rgb(22, 19, 15)'])

  console.log('scroll position of a tab')
  const pane = page.getByRole('tabpanel')
  await pane.evaluate((e) => { e.scrollTop = 300 }); await settle(page, 150)
  await tab(page, 'Diagnose'); await tab(page, 'Color')
  eq('the Color panel is where it was left', await pane.evaluate((e) => e.scrollTop), 300)
  await tab(page, 'Diagnose')

  console.log('status messages')
  await tab(page, 'Crop')
  const shown = () => st(page, () => [...document.querySelectorAll('[data-slot=toast]')].filter((e) => !e.hasAttribute('data-ending-style')).map((e) => e.textContent))
  await page.getByRole('button', { name: 'Level the horizon', exact: true }).click(); await settle(page, 300)
  eq('Level the horizon answers with a message', (await shown()).length, 1)
  eq('the message is not a tab stop', await st(page, () => document.querySelector('[data-slot=toast]').tabIndex), -1)
  await st(page, () => window.dispatchEvent(new Event('blur')))
  await settle(page, 2400)
  eq('its clock runs on while the window is inactive', await shown(), [])
  await st(page, () => window.dispatchEvent(new Event('focus')))
  await page.context().close()

  console.log('reduced motion, dark before the app starts')
  const calm = await open({ reducedMotion: 'reduce' })
  eq('with reduced motion no switch animates', await st(calm, () => [...document.querySelectorAll('[data-slot=switch], [data-slot=switch-thumb]')].map((e) => getComputedStyle(e)).filter((c) => c.transitionProperty !== 'none' && c.transitionDuration !== '0s').length), 0)
  await calm.context().close()
  const night = await browser.newContext({ viewport: { width: 1360, height: 900 }, colorScheme: 'dark' })
  const early = await night.newPage()
  await early.route('**/assets/*.js', async (r) => { await new Promise((res) => setTimeout(res, 1200)); await r.continue() })
  await early.goto(base, { waitUntil: 'commit' }); await early.waitForFunction(() => document.body && document.styleSheets.length > 0); await settle(early, 300)
  eq('the dark theme is there before the script has loaded', await st(early, () => [!!window.__secondLook, document.documentElement.classList.contains('dark'), getComputedStyle(document.body).backgroundColor]), [false, true, 'rgb(18, 26, 46)'])
  await night.close()

  console.log('touch')
  const tctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, locale: 'en-US' })
  const touch = await tctx.newPage()
  touch.on('pageerror', (e) => errors.push('uncaught: ' + e.message))
  await touch.goto(base); await touch.waitForFunction(() => window.__secondLook?.state.photos[0]?.base); await settle(touch, 600)
  await tab(touch, 'Color')
  const cdp = await tctx.newCDPSession(touch)
  const swipe = async (from, to) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from[0], y: from[1] }] })
    for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round(from[0] + (to[0] - from[0]) * i / 10), y: Math.round(from[1] + (to[1] - from[1]) * i / 10) }] }); await touch.waitForTimeout(16) }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await settle(touch, 500)
  }
  const contrast = touch.locator('[data-param=contrast]')
  await contrast.scrollIntoViewIfNeeded(); await settle(touch, 200)
  let cb = await contrast.boundingBox(), y0 = await st(touch, () => scrollY)
  await swipe([cb.x + cb.width * 0.5, cb.y + cb.height / 2], [cb.x + cb.width * 0.5 + 3, cb.y + cb.height / 2 - 160])
  check('a vertical swipe that starts on a slider scrolls the page', (await st(touch, () => scrollY)) - y0 > 100, `scrolled ${(await st(touch, () => scrollY)) - y0}`)
  await contrast.scrollIntoViewIfNeeded(); await settle(touch, 200)
  cb = await contrast.boundingBox(); y0 = await st(touch, () => scrollY)
  await swipe([cb.x + cb.width * 0.5, cb.y + cb.height / 2], [cb.x + cb.width * 0.8, cb.y + cb.height / 2 + 4])
  const dragged = (await sliders(touch)).contrast
  check('a sideways drag still moves the slider and scrolls nothing', dragged > 55 && dragged < 70 && (await st(touch, () => scrollY)) === y0, `contrast ${dragged}, scrolled ${(await st(touch, () => scrollY)) - y0}`)
  await tab(touch, 'Crop')
  eq('the keyboard hint is not shown on a touch screen, and still describes the crop box', await st(touch, () => [getComputedStyle(document.getElementById('crop-keys')).display, document.querySelector('[data-testid=view]').getAttribute('aria-describedby')]), ['none', 'crop-keys'])
  await tctx.close()

  check('no console errors', errors.length === 0, errors.join('\n      '))
} catch (e) {
  failed++
  console.log('FAIL  the run stopped: ' + (e && e.stack ? e.stack : e))
} finally {
  await browser.close()
  preview.kill()
}
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
