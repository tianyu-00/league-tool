import { describe, expect, it } from 'vitest'
import { isNewer, parseVersion } from './version.js'

describe('versions', () => {
  it('reads plain, v-prefixed and pre-release versions, and nothing else', () => {
    expect(parseVersion('0.26.1')).toEqual([0, 26, 1])
    expect(parseVersion('v1.2.3')).toEqual([1, 2, 3])
    expect(parseVersion('v1.2.3-beta.1')).toEqual([1, 2, 3])
    for (const bad of ['', 'latest', '1.2', '1.2.x', 'v1.2.3.4', null, 12]) {
      expect(parseVersion(bad)).toBeNull()
    }
  })

  it('compares by number, not as text', () => {
    expect(isNewer('0.27.0', '0.26.1')).toBe(true)
    expect(isNewer('v0.26.10', '0.26.9')).toBe(true) // 10 is above 9
    expect(isNewer('1.0.0', '0.99.99')).toBe(true)
    expect(isNewer('0.26.1', '0.26.1')).toBe(false)
    expect(isNewer('0.26.0', '0.26.1')).toBe(false)
    expect(isNewer('0.9.0', '0.10.0')).toBe(false)
  })

  it('says no when either side is not a version', () => {
    expect(isNewer('nightly', '0.26.1')).toBe(false)
    expect(isNewer('0.27.0', 'dev')).toBe(false)
  })
})
