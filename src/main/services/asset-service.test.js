import { describe, expect, it, vi } from 'vitest'
import { createAssetService } from './asset-service.js'

function setup(icons = {}) {
  const lcu = {
    getRaw: vi.fn(async (path) => {
      if (path.includes('/404')) throw new Error('LCU GET failed with 404')
      return { data: Buffer.from(path), contentType: 'image/png' }
    }),
  }
  const gameData = {
    iconPath: vi.fn(async (kind, id) => icons[`${kind}/${id}`] ?? null),
  }
  return { assets: createAssetService({ lcu, gameData }), lcu, gameData }
}

describe('asset service', () => {
  it('serves profile and champion icons from their fixed paths and caches them', async () => {
    const { assets, lcu, gameData } = setup()
    expect(await assets.resolve('lcu-asset://profile-icon/6293')).toMatchObject({
      contentType: 'image/png',
    })
    await assets.resolve('lcu-asset://profile-icon/6293')
    await assets.resolve('lcu-asset://champion/62')
    expect(lcu.getRaw.mock.calls.map(([p]) => p)).toEqual([
      '/lol-game-data/assets/v1/profile-icons/6293.jpg',
      '/lol-game-data/assets/v1/champion-icons/62.png',
    ])
    expect(gameData.iconPath).not.toHaveBeenCalled()
  })

  it('looks up item, spell, rune and augment icons in the game-data lists', async () => {
    const { assets, lcu } = setup({
      'item/3078': '/lol-game-data/assets/ASSETS/Items/Icons2D/3078_Trinity.png',
      'summoner-spell/4': '/lol-game-data/assets/DATA/Spells/Icons2D/Summoner_flash.png',
      'augment/1019': '/lol-game-data/assets/ASSETS/UX/Cherry/Augments/Icons/Eureka_small.png',
    })
    for (const url of [
      'lcu-asset://item/3078',
      'lcu-asset://summoner-spell/4',
      'lcu-asset://augment/1019',
    ]) {
      expect(await assets.resolve(url)).not.toBeNull()
    }
    expect(lcu.getRaw).toHaveBeenCalledWith(
      '/lol-game-data/assets/ASSETS/Items/Icons2D/3078_Trinity.png',
    )
    // Unknown ids (no icon in the list) are not fetched.
    expect(await assets.resolve('lcu-asset://rune/9999')).toBeNull()
    expect(lcu.getRaw).toHaveBeenCalledTimes(3)
  })

  it.each([
    ['an unknown asset kind', 'lcu-asset://lol-summoner/1'],
    ['a prototype key as kind', 'lcu-asset://constructor/1'],
    ['an LCU path smuggled in', 'lcu-asset://profile-icon/..%2F..%2Flol-summoner%2Fv1'],
    ['a non-numeric id', 'lcu-asset://champion/abc'],
    ['a negative id', 'lcu-asset://item/-1'],
    ['a malformed URL', 'not a url'],
  ])('refuses %s without calling the LCU', async (_, url) => {
    const { assets, lcu, gameData } = setup()
    expect(await assets.resolve(url)).toBeNull()
    expect(lcu.getRaw).not.toHaveBeenCalled()
    expect(gameData.iconPath).not.toHaveBeenCalled()
  })

  it('sends at most 4 icon requests to the client at once and shares duplicate requests', async () => {
    let active = 0
    let peak = 0
    const releases = []
    const lcu = {
      getRaw: vi.fn(async (path) => {
        active++
        peak = Math.max(peak, active)
        await new Promise((resolve) => releases.push(resolve))
        active--
        return { data: Buffer.from(path), contentType: 'image/png' }
      }),
    }
    const assets = createAssetService({ lcu, gameData: { iconPath: vi.fn() } })
    // 20 different champions plus the same one requested 5 more times.
    const requests = [
      ...Array.from({ length: 20 }, (_, i) => assets.resolve(`lcu-asset://champion/${i + 1}`)),
      ...Array.from({ length: 5 }, () => assets.resolve('lcu-asset://champion/1')),
    ]
    while (lcu.getRaw.mock.calls.length < 20 || releases.length) {
      await new Promise((r) => setTimeout(r, 0))
      releases.shift()?.()
    }
    const results = await Promise.all(requests)
    expect(results.every((r) => r !== null)).toBe(true)
    expect(lcu.getRaw).toHaveBeenCalledTimes(20)
    expect(peak).toBe(4)
  })

  it('returns null for icons the client does not have, and does not cache the failure', async () => {
    const { assets, lcu } = setup()
    expect(await assets.getProfileIcon(404)).toBeNull()
    expect(await assets.getProfileIcon(404)).toBeNull()
    expect(lcu.getRaw).toHaveBeenCalledTimes(2)
  })
})
