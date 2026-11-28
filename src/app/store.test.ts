import { describe, expect, it } from 'vitest'
import { fakePhoto } from './fixtures'
import { bump, cur, prefs, snapshot, state, subscribe } from './store'

describe('store', () => {
  it('bump moves the snapshot and tells every subscriber once', () => {
    let a = 0, b = 0
    const offA = subscribe(() => { a++ }), offB = subscribe(() => { b++ })
    const v = snapshot()
    bump()
    expect(snapshot()).toBe(v + 1)
    expect([a, b]).toEqual([1, 1])
    offA()
    bump()
    expect([a, b]).toEqual([1, 2])
    offB()
    bump()
    expect([a, b]).toEqual([1, 2])
  })
  it('a bump with a topic skips the subscribers that named other topics', () => {
    const heard: string[] = []
    const offs = [
      subscribe(() => { heard.push('all') }),
      subscribe(() => { heard.push('shell') }, []),
      subscribe(() => { heard.push('crop') }, ['crop']),
      subscribe(() => { heard.push('edits') }, ['crop', 'adjust']),
    ]
    const v = snapshot()
    bump('crop')
    expect(heard).toEqual(['all', 'crop', 'edits'])
    heard.length = 0
    bump('adjust')
    expect(heard).toEqual(['all', 'edits'])
    heard.length = 0
    bump('clip')
    expect(heard).toEqual(['all'])
    heard.length = 0
    bump()
    expect(heard).toEqual(['all', 'shell', 'crop', 'edits'])
    expect(snapshot()).toBe(v + 4) // every bump moves the snapshot, so a skipped component is current when it next renders
    for (const off of offs) off()
  })
  it('a subscriber may leave while being told', () => {
    let n = 0
    const off = subscribe(() => { n++; off() })
    const other = subscribe(() => { n += 10 })
    bump(); bump()
    other()
    expect(n).toBe(21)
  })
  it('cur is the photo at the current index, or nothing', () => {
    state.photos = []; state.cur = -1
    expect(cur()).toBeUndefined()
    const a = fakePhoto('gray'), b = fakePhoto('black')
    state.photos = [a, b]; state.cur = 1
    expect(cur()).toBe(b)
    state.photos = []; state.cur = -1
  })
  it('preferences survive a browser without storage', () => {
    expect(prefs.get('sl-lang')).toBeNull()
    expect(() => prefs.set('sl-lang', 'zh')).not.toThrow()
  })
})
