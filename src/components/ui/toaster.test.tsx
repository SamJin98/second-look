// @vitest-environment jsdom
import '../../test/setup'
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hideNotice, notify } from '@/app/notify'
import { Toaster } from './toaster'

const shown = (): string[] => [...document.querySelectorAll('[data-slot=toast]')].filter((e) => !e.hasAttribute('data-ending-style')).map((e) => e.textContent ?? '')

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { act(() => hideNotice()); vi.useRealTimers() })

describe('status messages', () => {
  it('one at a time, each for its own time, on a clock that an inactive window does not stop', () => {
    render(<Toaster label="Notices" />)
    act(() => notify('Added 2', 1800))
    expect(shown()).toEqual(['Added 2'])
    act(() => { window.dispatchEvent(new Event('blur')); vi.advanceTimersByTime(1700) })
    expect(shown()).toEqual(['Added 2'])
    act(() => notify('Already level'))
    expect(shown()).toEqual(['Already level'])
    act(() => { vi.advanceTimersByTime(2100) }) // the first message's 1800 ms no longer count
    expect(shown()).toEqual(['Already level'])
    act(() => { vi.advanceTimersByTime(200) })
    expect(shown()).toEqual([])
  })

  it('a message with no time stays until the next one or until it is hidden', () => {
    render(<Toaster label="Notices" />)
    act(() => notify('Reading 1 / 2', 0))
    act(() => { vi.advanceTimersByTime(60000) })
    expect(shown()).toEqual(['Reading 1 / 2'])
    act(() => hideNotice())
    expect(shown()).toEqual([])
  })

  it('is not a tab stop', () => {
    render(<Toaster label="Notices" />)
    act(() => notify('Already level'))
    expect((document.querySelector('[data-slot=toast]') as HTMLElement).tabIndex).toBe(-1)
  })
})
