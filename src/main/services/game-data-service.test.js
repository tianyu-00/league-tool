import { describe, expect, it, vi } from 'vitest'
import { createGameDataService, parseList } from './game-data-service.js'

// Shapes as the live client serves them (docs/lcu.md); names in the client's language.
const ITEMS = [
  { id: 1001, name: '鞋子', iconPath: '/lol-game-data/assets/ASSETS/Items/Icons2D/1001_Boots.png' },
  { id: 0, name: 'placeholder', iconPath: '/lol-game-data/assets/x.png' },
  { id: 2003, name: 'Potion', iconPath: '/lol-summoner/v1/current-summoner' },
  { id: 2004, name: 'Sneaky', iconPath: '/lol-game-data/assets/../../lol-summoner/v1' },
]
const STYLES = {
  schemaVersion: 2,
  styles: [
    {
      id: 8000,
      name: '精密',
      iconPath: '/lol-game-data/assets/v1/perk-images/Styles/7201_Precision.png',
    },
  ],
}
const AUGMENTS = [
  {
    id: 1019,
    nameTRA: ' Eureka ',
    augmentSmallIconPath: '/lol-game-data/assets/ASSETS/UX/Cherry/Augments/Icons/Eureka_small.png',
    rarity: 'kPrismatic',
  },
  { id: 9001, nameTRA: 'Event', rarity: 'kEventChoice' },
]

describe('parseList', () => {
  it('maps ids to names and icon paths, dropping bad ids and paths outside game data', () => {
    const items = parseList('item', ITEMS)
    expect([...items.keys()]).toEqual([1001, 2003, 2004])
    expect(items.get(1001)).toEqual({
      name: '鞋子',
      iconPath: '/lol-game-data/assets/ASSETS/Items/Icons2D/1001_Boots.png',
    })
    expect(items.get(2003)?.iconPath).toBeNull()
    expect(items.get(2004)?.iconPath).toBeNull()
  })

  it('reads rune styles from `styles` and augments from their own fields', () => {
    expect(parseList('rune-style', STYLES).get(8000)?.name).toBe('精密')
    expect(parseList('augment', AUGMENTS).get(1019)).toEqual({
      name: 'Eureka',
      iconPath: '/lol-game-data/assets/ASSETS/UX/Cherry/Augments/Icons/Eureka_small.png',
      rarity: 'prismatic',
    })
    expect(parseList('augment', AUGMENTS).get(9001)?.rarity).toBeNull()
    expect(parseList('item', { not: 'an array' }).size).toBe(0)
  })
})

describe('game data service', () => {
  it('loads each list once and serves icon paths and names from it', async () => {
    const lcu = { get: vi.fn(async () => ITEMS) }
    const gameData = createGameDataService({ lcu })
    expect(await gameData.iconPath('item', 1001)).toMatch(/1001_Boots/)
    expect(await gameData.names('item')).toMatchObject({ 1001: '鞋子' })
    expect(await gameData.iconPath('item', 424242)).toBeNull()
    expect(lcu.get).toHaveBeenCalledTimes(1)
    expect(lcu.get).toHaveBeenCalledWith('/lol-game-data/assets/v1/items.json')
  })

  it('retries a list that failed to load, and reloads after reset()', async () => {
    let fail = true
    const lcu = {
      get: vi.fn(async () => {
        if (fail) throw new Error('not connected')
        return ITEMS
      }),
    }
    const gameData = createGameDataService({ lcu })
    expect(await gameData.iconPath('item', 1001)).toBeNull()
    expect(await gameData.names('item')).toEqual({})
    fail = false
    expect(await gameData.iconPath('item', 1001)).toMatch(/1001_Boots/)
    gameData.reset()
    await gameData.iconPath('item', 1001)
    expect(lcu.get).toHaveBeenCalledTimes(4)
  })
})
