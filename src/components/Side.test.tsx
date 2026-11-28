// @vitest-environment jsdom
import '../test/setup'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createAgent } from '@ui-sdk/react/agent'
import { beforeEach, describe, expect, it } from 'vitest'
import { fakePhoto } from '@/app/fixtures'
import { bump, state } from '@/app/store'
import type { Photo } from '@/app/store'
import { Side } from './Side'

/* one bridge per file: it has no destroy */
const agent = createAgent()
let ph: Photo

beforeEach(() => {
  ph = fakePhoto('dullLake')
  Object.assign(state, { photos: [ph], cur: 0, tab: 'diag', lang: 'en', overlay: 'thirds', spiral: 0, splitOpen: false, crops: [], meters: [] })
})

const tab = (name: string): HTMLElement => screen.getByRole('tab', { name })
const selected = (): string[] => screen.getAllByRole('tab').filter((t) => t.getAttribute('aria-selected') === 'true').map((t) => t.textContent ?? '')

describe('tabs by keyboard', () => {
  it('Tab enters the list at the selected tab; arrows, Home and End select and show the panel', async () => {
    const user = userEvent.setup()
    render(<Side />)
    expect(screen.getByRole('tablist', { name: 'Tools' })).toBeTruthy()
    expect(selected()).toEqual(['Diagnose'])
    expect(screen.getByRole('tabpanel', { name: 'Diagnose' })).toBeTruthy()

    await user.tab()
    expect(document.activeElement).toBe(tab('Diagnose'))
    await user.keyboard('{ArrowRight}')
    expect(state.tab).toBe('color')
    expect(selected()).toEqual(['Color'])
    expect(document.activeElement).toBe(tab('Color'))
    const color = screen.getByRole('tabpanel', { name: 'Color' })
    expect(within(color).getByRole('slider', { name: 'Style strength' })).toBeTruthy()
    expect(screen.queryByRole('switch')).toBeNull() // the Diagnose panel is gone

    await user.keyboard('{ArrowRight}')
    expect(state.tab).toBe('crop')
    expect(within(screen.getByRole('tabpanel', { name: 'Crop' })).getByRole('radiogroup', { name: 'Shape' })).toBeTruthy()
    await user.keyboard('{ArrowRight}')
    expect(state.tab).toBe('diag') // wraps
    await user.keyboard('{End}')
    expect(state.tab).toBe('crop')
    await user.keyboard('{Home}')
    expect(state.tab).toBe('diag')
    await user.keyboard('{ArrowLeft}')
    expect(selected()).toEqual(['Crop'])
    expect(screen.getAllByRole('tab').filter((t) => t.tabIndex === 0)).toHaveLength(1)
  })

  it('Open crop on the composition row goes to the Crop tab', async () => {
    const user = userEvent.setup()
    render(<Side />)
    await user.click(screen.getByRole('button', { name: 'Open crop' }))
    expect(state.tab).toBe('crop')
    expect(selected()).toEqual(['Crop'])
    expect(document.activeElement).toBe(tab('Crop')) // the button is gone with its panel; focus must not fall to the page
  })
})

describe('switches by keyboard', () => {
  it('Space and Enter flip each fix and the style, as a plain button would; focus stays on the switch', async () => {
    const user = userEvent.setup()
    render(<Side />)
    const names = screen.getAllByRole('switch').map((s) => s.getAttribute('aria-label'))
    expect(names).toEqual(['Exposure', 'Tonal range', 'Horizon', 'Style'])
    const read: Record<string, () => unknown> = {
      Exposure: () => !!ph.fix.brighten, 'Tonal range': () => !!ph.fix.haze, Horizon: () => ph.angle === -3, Style: () => ph.look === ph.base!.look,
    }
    for (const name of names as string[]) {
      const sw = (): HTMLElement => screen.getByRole('switch', { name })
      expect(sw().getAttribute('aria-checked')).toBe('false')
      expect(sw().hasAttribute('aria-disabled')).toBe(false)
      act(() => sw().focus())
      await user.keyboard('{Enter}')
      expect(sw().getAttribute('aria-checked')).toBe('true')
      expect(read[name]()).toBe(true)
      await user.keyboard('{Enter}')
      expect(sw().getAttribute('aria-checked')).toBe('false')
      expect(read[name]()).toBe(false)
      await user.keyboard(' ')
      expect(sw().getAttribute('aria-checked')).toBe('true')
      expect(read[name]()).toBe(true)
      expect(document.activeElement).toBe(sw())
    }
    expect(screen.getByTestId('lead').textContent).toBe('3 fixed')
    expect(screen.getByRole('button', { name: 'Undo all' })).toBeTruthy()

    act(() => screen.getByRole('switch', { name: 'Exposure' }).focus())
    await user.keyboard(' ')
    expect(ph.fix.brighten).toBe(false)
    expect(screen.getByRole('switch', { name: 'Exposure' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByTestId('lead').textContent).toBe('1 thing to improve')
  })

  it('Fix all switches on every recommended fix and leaves the style alone', async () => {
    const user = userEvent.setup()
    render(<Side />)
    expect(screen.getByTestId('lead').textContent).toBe('3 things to improve')
    await user.click(screen.getByRole('button', { name: 'Fix all' }))
    const on = screen.getAllByRole('switch').map((s) => [s.getAttribute('aria-label'), s.getAttribute('aria-checked')])
    expect(on).toEqual([['Exposure', 'true'], ['Tonal range', 'true'], ['Horizon', 'true'], ['Style', 'false']])
    expect(ph.look).toBe('none')
    await user.click(screen.getByRole('button', { name: 'Undo all' }))
    expect(screen.getAllByRole('switch').every((s) => s.getAttribute('aria-checked') === 'false')).toBe(true)
  })
})

describe('the other panels', () => {
  it('a style moves the sliders; a double click puts a slider back; Mono pins saturation', async () => {
    const user = userEvent.setup()
    state.tab = 'color'
    render(<Side />)
    const slider = (name: string): HTMLInputElement => screen.getByRole('slider', { name })
    expect(slider('Style strength').disabled).toBe(true) // Natural has no strength
    expect(slider('Fade').value).toBe('0')
    await user.click(screen.getByRole('button', { name: 'Film' }))
    expect(screen.getByRole('button', { name: 'Film' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Natural' }).getAttribute('aria-pressed')).toBe('false')
    expect(slider('Style strength').disabled).toBe(false)
    expect(slider('Fade').value).toBe('28')
    expect(slider('Fade').getAttribute('aria-valuetext')).toBe('+28')

    act(() => slider('Fade').focus())
    await user.keyboard('{ArrowRight}{ArrowRight}')
    expect(slider('Fade').value).toBe('30')
    expect(ph.adjust.fade).toBeCloseTo(2, 10)
    await user.dblClick(slider('Fade'))
    expect(ph.adjust.fade).toBe(0)
    expect(slider('Fade').value).toBe('28')

    await user.click(screen.getByRole('button', { name: 'Mono' }))
    expect(slider('Saturation').value).toBe('-100')
    expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(1)
  })

  it('split toning is folded until asked for', async () => {
    const user = userEvent.setup()
    state.tab = 'color'
    render(<Side />)
    expect(screen.queryByRole('slider', { name: 'Shadow hue' })).toBeNull()
    const fold = screen.getByRole('button', { name: 'Split toning' })
    expect(fold.getAttribute('aria-expanded')).toBe('false')
    await user.click(fold)
    expect(fold.getAttribute('aria-expanded')).toBe('true')
    expect((screen.getByRole('slider', { name: 'Shadow hue' }) as HTMLInputElement).value).toBe('210')
  })

  it('shape chips are one radio group, moved by arrows; the spiral turns when chosen again', async () => {
    const user = userEvent.setup()
    state.tab = 'crop'
    render(<Side />)
    const shape = screen.getByRole('radiogroup', { name: 'Shape' })
    const checked = (g: HTMLElement): string[] => within(g).getAllByRole('radio').filter((r) => r.getAttribute('aria-checked') === 'true').map((r) => r.textContent ?? '')
    expect(checked(shape)).toEqual(['Free'])
    act(() => within(shape).getByRole('radio', { name: 'Free' }).focus())
    await user.keyboard('{ArrowRight}{ArrowRight}')
    expect(ph.aspect).toBe('1:1')
    expect(checked(shape)).toEqual(['1:1'])
    expect((ph.crop.w * ph.w) / (ph.crop.h * ph.h)).toBeCloseTo(1, 6)

    const guides = screen.getByRole('radiogroup', { name: 'Composition guides' })
    expect(checked(guides)).toEqual(['Thirds'])
    const spiral = within(guides).getByRole('radio', { name: 'Golden spiral' })
    await user.click(spiral)
    expect([state.overlay, state.spiral]).toEqual(['spiral', 0])
    await user.click(spiral)
    await user.click(spiral)
    expect([state.overlay, state.spiral]).toEqual(['spiral', 2])
    act(() => spiral.focus())
    await user.keyboard(' ')
    expect(state.spiral).toBe(3)
    await user.keyboard('{Enter}') // the chips were plain buttons: Enter presses one as Space does
    expect([state.overlay, state.spiral]).toEqual(['spiral', 0])
    act(() => within(guides).getByRole('radio', { name: 'Center' }).focus())
    await user.keyboard('{Enter}')
    expect(state.overlay).toBe('center')
    expect(checked(guides)).toEqual(['Center'])

    ph.crop = { x: 0, y: 0, w: ph.crop.w, h: ph.crop.h } // as if dragged to a corner
    act(() => within(shape).getByRole('radio', { name: '1:1' }).focus())
    await user.keyboard('{Enter}')
    expect(ph.crop.x).toBeGreaterThan(0) // Enter on the chosen shape builds its crop again

    act(() => screen.getByRole('slider', { name: 'Straighten' }).focus())
    await user.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}')
    expect(ph.angle).toBe(0.3)
    expect(screen.getByRole('slider', { name: 'Straighten' }).getAttribute('aria-valuetext')).toBe('0.3°')
    await user.keyboard('{Shift>}{ArrowRight}{/Shift}')
    expect(ph.angle).toBe(0.4)
    await user.keyboard('{PageUp}')
    expect(ph.angle).toBe(3.4)
  })

  it('slider keys follow a range input: Page Up and Page Down move a tenth of the range, Shift changes nothing', async () => {
    const user = userEvent.setup()
    state.tab = 'color'
    state.splitOpen = true
    render(<Side />)
    const slider = (name: string): HTMLInputElement => screen.getByRole('slider', { name })
    act(() => slider('Contrast').focus())
    await user.keyboard('{PageUp}')
    expect(slider('Contrast').value).toBe('20')
    await user.keyboard('{PageDown}{PageDown}')
    expect(slider('Contrast').value).toBe('-20')
    await user.keyboard('{Shift>}{ArrowRight}{ArrowRight}{ArrowLeft}{ArrowUp}{/Shift}')
    expect(slider('Contrast').value).toBe('-18')
    await user.keyboard('{End}{Shift>}{ArrowRight}{/Shift}')
    expect(slider('Contrast').value).toBe('100')
    act(() => slider('Shadow hue').focus())
    await user.keyboard('{PageUp}')
    expect(slider('Shadow hue').value).toBe('246')
    await user.click(screen.getByRole('button', { name: 'Film' }))
    act(() => slider('Style strength').focus())
    await user.keyboard('{PageDown}')
    expect(ph.lookAmt).toBe(60)
  })

  it('with no photo the slider readouts are empty', () => {
    Object.assign(state, { photos: [], cur: -1, tab: 'color' })
    const view = render(<Side />)
    const readouts = [...view.container.querySelectorAll('[data-slot=readout]')].map((e) => e.textContent)
    expect(readouts).toHaveLength(19) // 18 unfolded parameters and the strength, which shows its resting 70
    expect(readouts.filter((r) => r !== '')).toEqual(['70'])
    expect((screen.getByRole('slider', { name: 'Contrast' }) as HTMLInputElement).value).toBe('0')
  })

  it('a panel keeps how far it was scrolled while another tab shows', async () => {
    const user = userEvent.setup()
    state.tab = 'color'
    render(<Side />)
    const color = screen.getByRole('tabpanel', { name: 'Color' })
    color.scrollTop = 300
    color.dispatchEvent(new Event('scroll'))
    await user.click(tab('Diagnose'))
    expect(screen.getByRole('tabpanel', { name: 'Diagnose' }).scrollTop).toBe(0)
    await user.click(tab('Color'))
    expect(screen.getByRole('tabpanel', { name: 'Color' })).not.toBe(color)
    expect(screen.getByRole('tabpanel', { name: 'Color' }).scrollTop).toBe(300)
  })

  it('every button and control has a name, in Chinese too', () => {
    for (const lang of ['en', 'zh'] as const) for (const t of ['diag', 'color', 'crop'] as const) {
      Object.assign(state, { tab: t, lang })
      const view = render(<Side />)
      for (const role of ['button', 'switch', 'slider', 'radio', 'radiogroup', 'tab', 'tablist', 'tabpanel', 'meter'] as const) {
        for (const el of screen.queryAllByRole(role)) {
          const name = el.getAttribute('aria-label') || (el.getAttribute('aria-labelledby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join('') || el.textContent
          expect(name, `${lang} ${t} ${role}`).toBeTruthy()
        }
      }
      view.unmount()
    }
  })
})

describe('bumps that name what a drag changed', () => {
  it('a crop bump reaches the score, an adjust bump the sliders, and neither the tabs', () => {
    state.tab = 'crop'
    state.meters = [{ key: 'mt.all', value: 0.5 }]
    const view = render(<Side />)
    const meter = (): string | null => screen.getByRole('meter').getAttribute('aria-valuenow')
    expect(meter()).toBe('50')
    state.meters = [{ key: 'mt.all', value: 0.9 }]
    state.lang = 'zh' // stands for anything the tabs would show if they rendered again
    act(() => bump('crop'))
    expect(meter()).toBe('90')
    expect(selected()).toEqual(['Crop'])
    ph.angle = 2
    act(() => bump('adjust'))
    expect((view.container.querySelector('[data-param=angle] input') as HTMLInputElement).value).toBe('2')
    expect(selected()).toEqual(['Crop'])
    act(() => bump())
    expect(selected()).toEqual(['裁剪'])
  })
})

describe('an agent', () => {
  it('finds every control by name and can change it', async () => {
    render(<Side />)
    /* "closed" stands for the panels of the tabs that are not showing; like "more", it is not a control */
    const controls = (): ReturnType<typeof agent.snapshot> => agent.snapshot().filter((e) => !e.offPage && e.component !== 'more' && e.component !== 'closed')
    for (const e of controls()) expect(e.label, `${e.component} ${e.ref} has no name`).toBeTruthy()
    const labels = controls().map((e) => e.label)
    for (const label of ['Tools', 'Fix all', 'Exposure', 'Tonal range', 'Horizon', 'Style', 'Open crop', 'Reset photo']) expect(labels, `${label} is missing from the snapshot`).toContain(label)

    let result = await act(() => agent.act({ steps: [
      { ref: 'Exposure', action: 'setChecked', args: [true] },
      { ref: 'Tools', action: 'setValue', args: ['Color'] },
    ] }))
    expect(result.ok, result.error?.message).toBe(true)
    expect(ph.fix.brighten).toBe(true)
    expect(state.tab).toBe('color')

    for (const e of controls()) expect(e.label, `${e.component} ${e.ref} has no name`).toBeTruthy()
    const color = controls().map((e) => e.label)
    for (const label of ['Film', 'Style strength', 'Contrast', 'Split toning', 'Reset color']) expect(color, `${label} is missing from the snapshot`).toContain(label)
    result = await act(() => agent.act({ steps: [
      { ref: 'Contrast', action: 'setValue', args: [12] },
      { ref: 'Tools', action: 'setValue', args: ['Crop'] },
    ] }))
    expect(result.ok, result.error?.message).toBe(true)
    expect(ph.adjust.contrast).toBe(12)
    expect(state.tab).toBe('crop')

    for (const e of controls()) expect(e.label, `${e.component} ${e.ref} has no name`).toBeTruthy()
    const crop = controls().map((e) => e.label)
    for (const label of ['Shape', 'Straighten', 'Composition guides', 'Level the horizon', 'Reset crop']) expect(crop, `${label} is missing from the snapshot`).toContain(label)
    result = await act(() => agent.act({ steps: [
      { ref: 'Shape', action: 'setValue', args: ['16:9'] },
      { ref: 'Straighten', action: 'setValue', args: [2] },
      { ref: 'Composition guides', action: 'setValue', args: ['Diagonals'] },
    ] }))
    expect(result.ok, result.error?.message).toBe(true)
    expect(ph.aspect).toBe('16:9')
    expect(ph.angle).toBe(2)
    expect(state.overlay).toBe('diag')
  })
})
