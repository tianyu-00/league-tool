import { describe, expect, it, vi } from 'vitest'
import { createAssetService } from './asset-service.js'

function setup() {
  const lcu = {
    getRaw: vi.fn(async (path) => {
      if (path.includes('/404.jpg')) throw new Error('LCU GET failed with 404')
      return { data: Buffer.from('jpeg'), contentType: 'image/jpeg' }
    }),
  }
  return { assets: createAssetService({ lcu }), lcu }
}

describe('asset service', () => {
  it('serves profile icons from the LCU and caches them', async () => {
    const { assets, lcu } = setup()
    const icon = await assets.resolve('lcu-asset://profile-icon/6293')
    expect(icon).toEqual({ data: Buffer.from('jpeg'), contentType: 'image/jpeg' })
    await assets.resolve('lcu-asset://profile-icon/6293')
    expect(lcu.getRaw).toHaveBeenCalledTimes(1)
    expect(lcu.getRaw).toHaveBeenCalledWith('/lol-game-data/assets/v1/profile-icons/6293.jpg')
  })

  it.each([
    ['another asset kind', 'lcu-asset://champion/1'],
    ['an LCU path smuggled in', 'lcu-asset://profile-icon/..%2F..%2Flol-summoner%2Fv1'],
    ['a non-numeric id', 'lcu-asset://profile-icon/abc'],
    ['a negative id', 'lcu-asset://profile-icon/-1'],
    ['a malformed URL', 'not a url'],
  ])('refuses %s without calling the LCU', async (_, url) => {
    const { assets, lcu } = setup()
    expect(await assets.resolve(url)).toBeNull()
    expect(lcu.getRaw).not.toHaveBeenCalled()
  })

  it('returns null for icons the client does not have, and does not cache the failure', async () => {
    const { assets, lcu } = setup()
    expect(await assets.getProfileIcon(404)).toBeNull()
    expect(await assets.getProfileIcon(404)).toBeNull()
    expect(lcu.getRaw).toHaveBeenCalledTimes(2)
  })
})
