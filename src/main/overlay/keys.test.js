import { describe, expect, it } from 'vitest'
import { parseKeys } from './keys.js'

describe('parseKeys', () => {
  it('knows the keys a player is likely to pick, in any case', () => {
    expect(parseKeys('Tab')).toEqual([0x09])
    expect(parseKeys('alt')).toEqual([0x12])
    expect(parseKeys('Z')).toEqual([0x5a])
    expect(parseKeys('7')).toEqual([0x37])
    expect(parseKeys('F3')).toEqual([0x72])
    expect(parseKeys('F12')).toEqual([0x7b])
    expect(parseKeys('Alt+I')).toEqual([0x12, 0x49])
  })

  it('says null for anything else', () => {
    for (const bad of ['', 'Banana', 'F13', 'Ctrl+Shift+Alt+Z', 'Tab+', '+Z']) {
      expect(parseKeys(bad)).toBeNull()
    }
  })
})
