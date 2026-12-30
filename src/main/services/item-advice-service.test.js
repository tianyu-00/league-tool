import { describe, expect, it, vi } from 'vitest'
import {
  buildPrompt,
  catalogFor,
  createItemAdviceService,
  describeBuild,
  describeChanges,
} from './item-advice-service.js'

const CATALOG = [
  { id: 3075, name: '荆棘之甲', price: 2700 },
  { id: 3065, name: '振奋盔甲', price: 2900 },
  { id: 3111, name: '水银之靴', price: 1100 },
  { id: 3084, name: '心之钢', price: 3200 },
]
const NAMES = Object.fromEntries(CATALOG.map((i) => [i.id, i.name]))

const player = (championName, team, riotId, itemIDs) => ({
  championName,
  team,
  riotId,
  summonerName: riotId,
  level: 9,
  scores: { kills: 1, deaths: 2, assists: 3 },
  items: itemIDs.map((itemID) => ({ itemID, consumable: false })),
})
const game = (enemyItems = [3142], mine = [3084]) => ({
  activePlayer: {
    currentGold: 1130,
    riotId: 'Me#1',
    summonerName: 'Me',
    championStats: { armor: 80 },
  },
  allPlayers: [
    player('Alistar', 'ORDER', 'Me#1', mine),
    player('Zed', 'CHAOS', 'Foe#1', enemyItems),
  ],
  gameData: { gameMode: 'KIWI', gameTime: 600 },
})

function setup({
  answer,
  settings: overrides = {},
  catalog = CATALOG,
  flags = {},
  profiles = true,
} = {}) {
  let time = 1_000_000
  let phase = 'InProgress'
  let current = { itemAdvice: true, aiApiKey: 'AIzaKEY', aiModel: 'm', ...overrides }
  let board = game()
  const clientListeners = []
  const settingsListeners = []
  const ai = {
    generateJson: vi.fn(
      async () =>
        answer ?? {
          ok: true,
          data: {
            summary: '1 AD assassin',
            analysis: ' One assassin: armor first. ',
            items: [
              { id: 3084, reason: 'already owned' },
              { id: 3075, reason: 'armor vs AD' },
              { id: 999999, reason: 'not in the catalog' },
              { id: 3075, reason: 'twice' },
              { id: 3111, reason: 'tenacity' },
            ],
          },
        },
    ),
  }
  const championBuild = vi.fn(async () => ({
    ok: true,
    source: 'arammayhem.com',
    build: {
      games: 0,
      starterItems: [],
      coreItems: [{ ids: [3084, 3075], pickRate: 0.4, winRate: 0.55, games: 100 }],
      boots: [{ ids: [3111], pickRate: 0.7, winRate: null, games: 100 }],
      lastItems: [],
    },
  }))
  const service = createItemAdviceService({
    clientState: {
      get: () => ({ phase }),
      onChange: (fn) => (clientListeners.push(fn), () => {}),
    },
    live: { get: vi.fn(async () => board) },
    gameData: {
      names: async () => NAMES,
      itemCatalog: async () => catalog,
      championId: async () => 25,
      locale: async () => 'zh_CN',
      itemTexts: async () => ({ 3142: 'Ghostblade stuff' }),
      itemFlags: async () => ({
        3084: { antiHeal: false, heals: false, armor: false, magicResist: false },
        3142: { antiHeal: false, heals: true, armor: false, magicResist: false },
        ...flags,
      }),
      championProfiles: async (names = []) =>
        !profiles
          ? {}
          : {
              ...Object.fromEntries(
                names.map((name) => [
                  name,
                  {
                    roles: ['support'],
                    attackType: 'ranged',
                    damageType: 'magic',
                    damage: 1,
                    durability: 1,
                    crowdControl: 2,
                    mobility: 1,
                    utility: 3,
                  },
                ]),
              ),
              Zed: {
                roles: ['assassin'],
                attackType: 'melee',
                damageType: 'physical',
                damage: 3,
                durability: 1,
                crowdControl: 1,
                mobility: 3,
                utility: 0,
              },
            },
    },
    ai,
    championBuild,
    settings: { get: () => current, onChange: (fn) => (settingsListeners.push(fn), () => {}) },
    now: () => time,
    pollMs: 1e9,
  })
  return {
    service,
    ai,
    championBuild,
    wait: (ms) => (time += ms),
    buy: (items) => (board = game(items)),
    own: (items) => (board = game([3142], items)),
    setPhase(next) {
      phase = next
      for (const fn of clientListeners) fn()
    },
    setSettings(patch) {
      current = { ...current, ...patch }
      for (const fn of settingsListeners) fn()
    },
  }
}

describe('the item advice', () => {
  it('asks once the items have stopped changing, and shows only real, new items', async () => {
    const t = setup()
    await t.service.tick() // first picture: the pause starts
    expect(t.ai.generateJson).not.toHaveBeenCalled()
    t.wait(7000)
    await t.service.tick()
    expect(t.ai.generateJson).toHaveBeenCalledTimes(1)
    // it is told to write in the client's language
    expect(t.ai.generateJson.mock.calls[0][0].system).toContain('in Chinese (China)')
    expect(t.service.get().labels).toEqual({ title: '下一步考虑', gold: '金币' })
    t.service.setHeld(true)
    const state = t.service.get()
    expect(state).toMatchObject({
      active: true,
      visible: true,
      summary: '1 AD assassin',
      note: 'One assassin: armor first.',
      gold: 1130,
    })
    // the owned item, the unknown id and the repeat are dropped
    expect(state.items.map((i) => i.id)).toEqual([3075, 3111])
    expect(state.items[0]).toMatchObject({ name: '荆棘之甲', reason: 'armor vs AD', price: 2700 })
  })

  it('waits for the player’s champion profile instead of asking without it', async () => {
    const t = setup({ profiles: false })
    await t.service.tick()
    t.wait(7000)
    for (let i = 0; i < 5; i++) await t.service.tick()
    expect(t.ai.generateJson).not.toHaveBeenCalled() // the client may still be loading
    await t.service.tick()
    expect(t.ai.generateJson).toHaveBeenCalledTimes(1) // it never comes: ask anyway
  })

  it('puts affordable starters first on the first purchase, and only then', async () => {
    const catalog = [
      ...CATALOG,
      { id: 1036, name: 'Long Sword', price: 350, part: true, to: [3084] },
      { id: 1038, name: 'B. F. Sword', price: 1300, part: true, to: [3084] },
    ]
    const answer = {
      ok: true,
      data: {
        summary: 's',
        analysis: 'a',
        starters: [
          { id: 1036, reason: 'builds to it' },
          { id: 1038, reason: 'too dear' },
        ],
        items: [{ id: 3075, reason: 'armor' }],
      },
    }
    const t = setup({ answer, catalog })
    t.own([]) // nothing bought yet
    t.service.setHeld(true)
    await t.service.tick()
    t.wait(7000)
    await t.service.tick()
    // 1130 gold: the 1300 part is out of reach
    expect(t.service.get().items.map((i) => i.id)).toEqual([1036, 3075])
    // with a finished item owned, starters are ignored
    const u = setup({ answer, catalog })
    await u.service.tick()
    u.wait(7000)
    await u.service.tick()
    expect(u.service.get().items.map((i) => i.id)).toEqual([3075])
  })

  it('asks again when someone buys, but not in a burst of purchases', async () => {
    const t = setup()
    await t.service.tick()
    t.wait(7000)
    await t.service.tick()
    t.buy([3142, 3157])
    t.wait(30_000)
    await t.service.tick() // seen just now: wait for the pause
    expect(t.ai.generateJson).toHaveBeenCalledTimes(1)
    t.wait(7000)
    await t.service.tick()
    expect(t.ai.generateJson).toHaveBeenCalledTimes(2)
  })

  it('waits 30 seconds between questions, and never sends the same picture twice', async () => {
    const t = setup()
    await t.service.tick()
    t.wait(7000)
    await t.service.tick()
    expect(t.ai.generateJson).toHaveBeenCalledTimes(1)
    // a purchase right after: the pause is over in 7 s, but 30 s must pass since the question
    t.buy([3142, 3157])
    await t.service.tick()
    t.wait(7000)
    await t.service.tick()
    t.wait(22_000)
    await t.service.tick()
    expect(t.ai.generateJson).toHaveBeenCalledTimes(1)
    t.wait(1500)
    await t.service.tick()
    expect(t.ai.generateJson).toHaveBeenCalledTimes(2)
    // nothing changes for ten minutes: nothing is sent (no timer refresh)
    for (let i = 0; i < 10; i++) {
      t.wait(60_000)
      await t.service.tick()
    }
    expect(t.ai.generateJson).toHaveBeenCalledTimes(2)
  })

  it('shows the model its last suggestions on the next question', async () => {
    const t = setup()
    await t.service.tick()
    t.wait(7000)
    await t.service.tick()
    expect(t.ai.generateJson.mock.calls[0][0].prompt).not.toContain('previous suggestions')
    t.buy([3142, 3157])
    await t.service.tick()
    t.wait(40_000)
    await t.service.tick()
    const prompt = t.ai.generateJson.mock.calls[1][0].prompt
    expect(prompt).toContain(
      'Your previous suggestions:\n荆棘之甲(3075): armor vs AD\n水银之靴(3111): tenacity',
    )
    expect(prompt).toContain(
      'Zed [assassin, melee, physical damage, dmg 3 dur 1 cc 1 mob 3 util 0]',
    )
    expect(prompt).toContain('Ghostblade stuff')
    expect(prompt).toContain('Reduces healing already on my team: none')
    expect(prompt).toContain('enemy team: Zed (item)')
    expect(prompt).toContain('Enemy summary: 1 champions known; tanks 0')
    expect(prompt).toContain('main damage physical 1, magic 0, mixed 0')
    expect(prompt).toContain('lifesteal or omnivamp 1.')
  })

  it('asks again about the same picture when the last question got no answer', async () => {
    const t = setup({ answer: { ok: false, reason: 'FAILED', message: 'The API answered 503.' } })
    await t.service.tick()
    t.wait(7000)
    await t.service.tick()
    t.wait(31_000)
    await t.service.tick()
    expect(t.ai.generateJson).toHaveBeenCalledTimes(2)
  })

  it('shows only while the key is held, and is gone when the game ends', async () => {
    const t = setup()
    await t.service.tick()
    t.wait(7000)
    await t.service.tick()
    // there is advice, but the key is not down
    expect(t.service.get()).toMatchObject({ held: false, visible: false })
    t.service.setHeld(true)
    expect(t.service.get().visible).toBe(true)
    t.service.setHeld(false)
    expect(t.service.get().visible).toBe(false)
    t.service.setHeld(true)
    t.setPhase('EndOfGame')
    expect(t.service.get()).toMatchObject({ active: false, visible: false, items: [] })
  })

  it('does nothing without the setting or a key', async () => {
    for (const off of [{ itemAdvice: false }, { aiApiKey: '' }]) {
      const t = setup({ settings: off })
      await t.service.tick()
      t.wait(7000)
      await t.service.tick()
      expect(t.service.get().active).toBe(false)
    }
  })

  it('stops asking when the key is refused, until the settings change', async () => {
    const t = setup({
      answer: { ok: false, reason: 'BAD_KEY', message: 'Google did not accept the API key.' },
    })
    await t.service.tick()
    t.wait(7000)
    await t.service.tick()
    expect(t.service.get().error).toMatch(/API key/)
    t.buy([1, 2])
    t.wait(60_000)
    await t.service.tick()
    t.wait(7000)
    await t.service.tick()
    expect(t.ai.generateJson).toHaveBeenCalledTimes(1)
    t.setSettings({ aiApiKey: 'AIzaNEW' })
    t.wait(60_000)
    await t.service.tick()
    t.wait(7000)
    await t.service.tick()
    expect(t.ai.generateJson).toHaveBeenCalledTimes(2)
  })
})

describe('the answer to enemy healing', () => {
  const withAnti = [...CATALOG, { id: 3033, name: '凡性的提醒', price: 3000, antiHeal: true }]
  const answer = (healing, antiHealItemId) => ({
    ok: true,
    data: {
      healing,
      antiHealItemId,
      analysis: '',
      summary: 'x',
      items: [
        { id: 3075, reason: 'a' },
        { id: 3111, reason: 'b' },
        { id: 3065, reason: 'c' },
      ],
    },
  })
  const picks = async (t) => {
    await t.service.tick()
    t.wait(7000)
    await t.service.tick()
    return t.service.get().items.map((i) => i.id)
  }

  it('puts the item the model named for the healing among the picks', async () => {
    const t = setup({ catalog: withAnti, answer: answer('heavy', 3033) })
    expect(await picks(t)).toEqual([3075, 3033, 3111])
  })

  it('leaves the list alone with no healing, when the team already has one, or for any other item', async () => {
    const none = setup({ catalog: withAnti, answer: answer('none', 3033) })
    expect(await picks(none)).toEqual([3075, 3111, 3065])
    // 3084 is the player's own item here, and it reduces healing
    const has = setup({
      catalog: withAnti,
      answer: answer('heavy', 3033),
      flags: { 3084: { antiHeal: true, heals: false, armor: false, magicResist: false } },
    })
    expect(await picks(has)).toEqual([3075, 3111, 3065])
    const other = setup({ catalog: withAnti, answer: answer('heavy', 3075) }) // not an anti-heal item
    expect(await picks(other)).toEqual([3075, 3111, 3065])
  })
})

describe('the connection test', () => {
  it('says whether the saved key and model work, without needing a game', async () => {
    const good = setup()
    expect(await good.service.testConnection()).toMatchObject({ ok: true })
    expect(good.ai.generateJson.mock.calls[0][0]).toMatchObject({ apiKey: 'AIzaKEY', model: 'm' })
    const bad = setup({
      answer: { ok: false, reason: 'BAD_KEY', message: 'Google did not accept the API key.' },
    })
    expect(await bad.service.testConnection()).toEqual({
      ok: false,
      message: 'Google did not accept the API key.',
    })
    const none = setup({ settings: { aiApiKey: '' } })
    expect(await none.service.testConnection()).toEqual({
      ok: false,
      message: 'Add an API key first.',
    })
    expect(none.ai.generateJson).not.toHaveBeenCalled()
  })
})

describe('the prompt', () => {
  it('has the situation and the catalog, and no player names', () => {
    const snapshot = {
      mode: 'KIWI',
      time: 603,
      gold: 1130,
      stats: { armor: 80 },
      players: [
        {
          champion: 'Alistar',
          side: 'mine',
          isMe: true,
          level: 9,
          kills: 1,
          deaths: 2,
          assists: 3,
          isDead: false,
          items: [3084],
        },
        {
          champion: 'Zed',
          side: 'enemy',
          isMe: false,
          level: 9,
          kills: 5,
          deaths: 0,
          assists: 1,
          isDead: true,
          items: [],
        },
      ],
    }
    const text = buildPrompt(
      snapshot,
      CATALOG.map((i) =>
        i.id === 3075
          ? { ...i, text: '150 health, 75 armor | Thorns', antiHeal: true, tags: ['armor'] }
          : i,
      ),
      NAMES,
    )
    expect(text).toContain('time 10:03')
    expect(text).toContain('my gold 1130')
    expect(text).toContain('Alistar L9 1/2/3: 心之钢(3084)')
    expect(text).toContain('Me (the player')
    expect(text).toContain('Zed L9 5/0/1 dead: none')
    expect(text).toContain('3111 水银之靴 1100')
    expect(text).toContain(
      '3075 荆棘之甲 2700 [reduces healing, armor]: 150 health, 75 armor | Thorns',
    )
  })
})

describe('what changed between two pictures', () => {
  const at = (gold, enemyItems, enemyKills) => ({
    gold,
    players: [
      { champion: 'Alistar', side: 'mine', isMe: true, kills: 1, items: [3084] },
      { champion: 'Zed', side: 'enemy', isMe: false, kills: enemyKills, items: enemyItems },
    ],
  })
  it('lists purchases, sales, kills and gold, and nothing when nothing changed', () => {
    const lines = describeChanges(at(100, [3142, 3111], 2), at(900, [3142, 3075], 4), NAMES)
    expect(lines).toEqual([
      'Enemy Zed bought 荆棘之甲, sold or lost 水银之靴, 2 more kills',
      'My gold 100 -> 900',
    ])
    expect(describeChanges(at(100, [3142], 2), at(100, [3142], 2), NAMES)).toEqual([])
  })
})

describe('the popular build', () => {
  it('says nothing when there is no data', () => {
    expect(
      describeBuild({ games: 1, starterItems: [], coreItems: [], boots: [], lastItems: [] }, {}),
    ).toEqual([])
  })
})

describe('what can be bought in the mode', () => {
  const items = [
    { id: 3026, name: 'Guardian Angel', price: 3200 },
    { id: 3031, name: 'Infinity Edge', price: 3500 },
    { id: 1036, name: 'Long Sword', price: 350, part: true, to: [3031] },
    { id: 1038, name: 'B. F. Sword', price: 1300, part: true, to: [3026] },
    { id: 9999, name: 'New Item', price: 3000 },
  ]
  const maps = new Map([
    [3026, new Set([11])], // not on the Howling Abyss
    [3031, new Set([11, 12])],
    [1036, new Set([11, 12])],
    [1038, new Set([11, 12])],
  ])

  it('drops items not sold on the mode’s map, and parts that only build into them', () => {
    const ids = catalogFor(items, maps, 'KIWI').map((i) => i.id)
    expect(ids).toEqual([3031, 1036, 9999]) // an item the data does not know is kept
    expect(catalogFor(items, maps, 'CLASSIC').map((i) => i.id)).toContain(3026)
  })

  it('keeps everything when the data is unavailable', () => {
    expect(catalogFor(items, null, 'KIWI')).toEqual(items)
  })

  it('lists parts in the prompt only for the first purchase, with what they build into', () => {
    const me = (owned) => ({
      champion: 'Janna',
      side: 'mine',
      isMe: true,
      level: 1,
      kills: 0,
      deaths: 0,
      assists: 0,
      isDead: false,
      items: owned,
    })
    const base = { mode: 'KIWI', time: 30, stats: {}, gold: 1400 }
    const names = { 3031: 'Infinity Edge' }
    const first = buildPrompt(
      { ...base, players: [me([])] },
      catalogFor(items, maps, 'KIWI'),
      names,
    )
    expect(first).toContain('Components and starters')
    expect(first).toContain('1036 Long Sword 350 -> Infinity Edge')
    const later = buildPrompt(
      { ...base, players: [me([3031])] },
      catalogFor(items, maps, 'KIWI'),
      names,
    )
    expect(later).not.toContain('Components and starters')
  })
})
