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
    augmentNameId: 'Eureka',
    nameTRA: ' Eureka ',
    augmentSmallIconPath: '/lol-game-data/assets/ASSETS/UX/Cherry/Augments/Icons/Eureka_small.png',
    rarity: 'kPrismatic',
  },
  { id: 9001, nameTRA: 'Event', rarity: 'kEventChoice' },
]

const CHAMPIONS = [
  { id: -1, name: 'None', alias: 'None' },
  { id: 223, name: '河流之王', alias: 'TahmKench' },
  { id: 224, name: 'No alias' },
]

const SPELLS = [
  { id: 4, name: '闪现', iconPath: null, gameModes: ['CLASSIC', 'ARAM', 'KIWI'] },
  { id: 3, name: '虚弱', iconPath: null, gameModes: ['CLASSIC', 'ARAM'] },
  { id: 54, name: '占位', iconPath: null },
]

describe('the item catalog', () => {
  const entry = (id, extra) => ({
    id,
    name: `item${id}`,
    priceTotal: 3000,
    inStore: true,
    to: [],
    ...extra,
  })
  const raw = [
    entry(3084),
    entry(3010, { to: [3003] }), // a component
    entry(1001, { priceTotal: 300 }), // too cheap to be a finished item
    entry(223084), // an Arena copy
    entry(3500, { requiredChampion: 'Viego' }),
    entry(3501, { inStore: false }),
    entry(3502, { isEnchantment: true }),
    entry(3111, { priceTotal: 1100 }), // boots
  ]

  it('lists the finished items that can be bought, and nothing else', async () => {
    const lcu = { get: vi.fn(async () => raw) }
    const catalog = await createGameDataService({ lcu }).itemCatalog()
    expect(catalog.map((i) => i.id)).toEqual([3084, 3111])
    expect(catalog[1]).toEqual({ id: 3111, name: 'item3111', price: 1100 })
  })
})

describe('parseList', () => {
  it('maps ids to names and icon paths, dropping bad ids and paths outside game data', () => {
    const items = parseList('item', ITEMS)
    expect([...items.keys()]).toEqual([1001, 2003, 2004])
    expect(items.get(1001)).toEqual({
      name: '鞋子',
      iconPath: '/lol-game-data/assets/ASSETS/Items/Icons2D/1001_Boots.png',
      price: 0,
      final: false,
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
      nameId: 'Eureka',
    })
    expect(parseList('augment', AUGMENTS).get(9001)?.rarity).toBeNull()
    expect(parseList('champion', CHAMPIONS).get(223)).toEqual({
      name: '河流之王',
      iconPath: null,
      alias: 'TahmKench',
    })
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

  it('lists augments with their internal names and champions with their keys', async () => {
    const lcu = { get: vi.fn(async (path) => (path.includes('cherry') ? AUGMENTS : CHAMPIONS)) }
    const gameData = createGameDataService({ lcu })
    expect(await gameData.augments()).toEqual([
      { id: 1019, nameId: 'Eureka', name: 'Eureka', rarity: 'prismatic' },
      { id: 9001, nameId: '', name: 'Event', rarity: null },
    ])
    // The placeholder (id -1) and champions without a key are left out.
    expect(await gameData.champions()).toEqual([{ id: 223, alias: 'TahmKench' }])
    const offline = createGameDataService({
      lcu: { get: vi.fn().mockRejectedValue(new Error('x')) },
    })
    expect(await offline.augments()).toEqual([])
    expect(await offline.champions()).toEqual([])
  })

  it('lists the spells a game mode allows (Exhaust is not in Mayhem)', async () => {
    const gameData = createGameDataService({ lcu: { get: vi.fn(async () => SPELLS) } })
    expect(await gameData.spellsForMode('KIWI')).toEqual([4])
    expect(await gameData.spellsForMode('ARAM')).toEqual([4, 3])
    expect(await gameData.spellsForMode('NOPE')).toEqual([])
    const offline = createGameDataService({
      lcu: { get: vi.fn().mockRejectedValue(new Error('x')) },
    })
    expect(await offline.spellsForMode('KIWI')).toEqual([]) // unknown, not "none"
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
