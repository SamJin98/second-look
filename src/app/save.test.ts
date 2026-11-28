import { describe, expect, it } from 'vitest'
import { outName, uniqueName } from './save'

describe('file names', () => {
  it('replaces the extension and marks the file as ours', () => {
    expect(outName({ sample: false, name: 'IMG_0012.HEIC' })).toBe('IMG_0012-secondlook.jpg')
    expect(outName({ sample: false, name: 'holiday.final.jpeg' })).toBe('holiday.final-secondlook.jpg')
    expect(outName({ sample: false, name: 'noextension' })).toBe('noextension-secondlook.jpg')
  })
  it('names the sample in plain ASCII and never leaves the name empty', () => {
    expect(outName({ sample: true, name: 'sample' })).toBe('sample-secondlook.jpg')
    expect(outName({ sample: false, name: '.jpg' })).toBe('photo-secondlook.jpg')
  })
  it('takes out characters a file system refuses', () => {
    expect(outName({ sample: false, name: 'a/b\\c:d*e?f"g<h>i|j.png' })).toBe('a_b_c_d_e_f_g_h_i_j-secondlook.jpg')
    expect(outName({ sample: false, name: '海边 日落.jpg' })).toBe('海边 日落-secondlook.jpg')
  })
  it('numbers photos that share a name inside one zip', () => {
    const taken = new Set<string>()
    expect(uniqueName('a-secondlook.jpg', taken)).toBe('a-secondlook.jpg')
    expect(uniqueName('a-secondlook.jpg', taken)).toBe('a-secondlook-2.jpg')
    expect(uniqueName('a-secondlook.jpg', taken)).toBe('a-secondlook-3.jpg')
    expect(uniqueName('b-secondlook.jpg', taken)).toBe('b-secondlook.jpg')
    expect([...taken]).toEqual(['a-secondlook.jpg', 'a-secondlook-2.jpg', 'a-secondlook-3.jpg', 'b-secondlook.jpg'])
  })
})
