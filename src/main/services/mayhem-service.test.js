import { describe, expect, it, vi } from 'vitest'
import { StatsError } from '../stats/index.js'
import { createMayhemService } from './mayhem-service.js'

// The client's lists (ids invented, names as the client spells them) and the sites' normalised
// answers (src/main/stats/types.js).
const CLIENT_AUGMENTS = [
  { id: 22, nameId: 'Deft', name: '灵巧', rarity: 'silver' }, // Arena's: ignored for combos
  { id: 1105, nameId: 'ARAM_OceanSoul', name: '海洋龙魂', rarity: 'prismatic' },
  { id: 1152, nameId: 'ARAM_Quest_SteelYourHeart', name: '钢化你心', rarity: null },
]
const CHAMPIONS = [
  { id: 25, alias: 'Morgana' },
  { id: 26, alias: 'Zilean' },
]
const spellOption = (ids) => ({ ids, games: 10, pickRate: 0.5, winRate: 0.5 })
// Normal ARAM data: its favourite pair has Exhaust (3), which Mayhem does not allow.
const BUILD = {
  championId: 25,
  games: 100,
  coreItems: [],
  summonerSpells: [spellOption([3, 4]), spellOption([4, 6])],
}
const AUGMENT_STATS = [
  { id: 1105, tier: 0, score: 90, pickRate: 0.05 },
  { id: 1152, tier: 2, score: 70, pickRate: 0.03 },
  { id: 5000, tier: 5, score: 10, pickRate: 0.001 }, // not in the client's list: no rarity
]
const RAW_COMBOS = [
  {
    id: 1,
    championKey: 'Morgana',
    augments: [{ slug: 'ocean_soul', names: { 'zh-CN': '海洋龙魂' } }],
    tags: ['strong'],
    url: 'https://arammayhem.com/combo/morgana-ocean-soul-1/',
  },
  {
    id: 2,
    championKey: 'Zilean',
    augments: [{ slug: 'ocean_soul', names: { 'zh-CN': '海洋龙魂' } }],
    tags: [],
    url: null,
  },
]
// arammayhem.com's build page for Morgana, as read (see stats/arammayhem-page.js).
const ITEM_ROW = (slugs, pickRate) => ({ slugs, pickRate, winRate: 0.5 })
const PAGE = {
  tier: { label: 'S+', rank: 7 },
  augments: [
    { slug: 'ocean-soul', rarity: 'prismatic', tier: 'A+', rank: 11, pickRate: 0.14 },
    { slug: 'not-in-the-client', rarity: 'gold', tier: 'S', rank: 2, pickRate: 0.12 },
  ],
  combos: [{ slug: 'morgana-ocean-soul-1', rating: 'A', note: 'CC a group first.' }],
  skillPriorities: [{ order: ['Q', 'E', 'W'], pickRate: 0.35, winRate: 0.52 }],
  skillOrders: [{ order: Array(15).fill('Q'), pickRate: 0.12, winRate: 0.52 }],
  starterItems: [ITEM_ROW(['fated_ashes'], 0.09), ITEM_ROW(['unknown_item'], 0.5)],
  boots: [],
  coreItems: [ITEM_ROW(['blackfire_torch', 'fated_ashes'], 0.24)],
  lastItems: [],
}
const AUGMENT_INDEX = [
  { slug: 'ocean-soul', names: { en: 'Ocean Soul', 'zh-CN': '海洋龙魂' }, pickRate: 0.25 },
  { slug: 'not-in-the-client', names: { en: 'Nothing', 'zh-CN': '没有这个' } },
]
const TIERS = [
  { championId: 26, tier: 3, rank: 72 },
  { championId: 25, tier: 1, rank: 6 },
]

function setup({
  stats = {},
  gameData = {},
  source = 'opgg',
  buildSource = source,
  opggCombos = false,
} = {}) {
  const deps = {
    settings: { get: () => ({ championInfoSource: source, buildSource, opggCombos }) },
    stats: {
      opgg: {
        getBuild: vi.fn(async () => BUILD),
        getAugments: vi.fn(async () => AUGMENT_STATS),
        getChampionTiers: vi.fn(async () => TIERS),
        ...stats.opgg,
      },
      arammayhem: {
        getCombos: vi.fn(async () => RAW_COMBOS),
        getCommunityCombos: vi.fn(async () => []),
        getAugmentTiers: vi.fn(async () => new Map([['ocean-soul', 'S-']])),
        getChampionIndex: vi.fn(async () => new Map([['Morgana', 'morgana']])),
        getChampionPage: vi.fn(async () => PAGE),
        getAugmentIndex: vi.fn(async () => AUGMENT_INDEX),
        getItemIndex: vi.fn(
          async () =>
            new Map([
              ['fated_ashes', 3010],
              ['blackfire_torch', 2503],
            ]),
        ),
        ...stats.arammayhem,
      },
    },
    gameData: {
      augments: vi.fn(async () => CLIENT_AUGMENTS),
      champions: vi.fn(async () => CHAMPIONS),
      augmentRarities: vi.fn(async () => ({ 1105: 'prismatic', 22: 'silver' })),
      spellsForMode: vi.fn(async () => [1, 4, 6, 7, 13, 14, 21, 32]),
      ...gameData,
    },
  }
  return { service: createMayhemService(deps), ...deps }
}

describe('Mayhem service', () => {
  it('combines OP.GG’s build, augments with their rarity, and its tier (no combos: those are arammayhem.com’s)', async () => {
    const { service, stats } = setup()
    const result = await service.getMayhemChampion(25)
    expect(result).toEqual({
      ok: true,
      championId: 25,
      source: 'opgg',
      buildSource: 'opgg',
      tier: { tier: 1, rank: 6 },
      build: { ...BUILD, summonerSpells: [spellOption([4, 6])] },
      augments: [
        { id: 1105, tier: 0, score: 90, pickRate: 0.05, rarity: 'prismatic' },
        { id: 1152, tier: 2, score: 70, pickRate: 0.03, rarity: null },
        { id: 5000, tier: 5, score: 10, pickRate: 0.001, rarity: null },
      ],
      combos: null,
      unavailable: [],
    })
    expect(stats.arammayhem.getChampionPage).not.toHaveBeenCalled()
    expect(stats.arammayhem.getCombos).not.toHaveBeenCalled()
  })

  it('uses only arammayhem.com when that is the source: its augments, build, combos and tier', async () => {
    const { service, stats } = setup({ source: 'arammayhem' })
    const result = await service.getMayhemChampion(25)
    expect(result).toMatchObject({
      ok: true,
      championId: 25,
      source: 'arammayhem',
      tier: { tier: 0, rank: 7, label: 'S+' },
      unavailable: [],
    })
    // Its own letter tier and pick rate; an augment the client does not have is left out.
    expect(result.augments).toEqual([
      { id: 1105, tier: 2, label: 'A+', score: 0, pickRate: 0.14, rarity: 'prismatic' },
    ])
    // Items matched to the client's ids; a row with an unknown item is dropped; no spells or runes.
    expect(result.build.starterItems.map((o) => o.ids)).toEqual([[3010]])
    expect(result.build.coreItems.map((o) => o.ids)).toEqual([[2503, 3010]])
    expect(result.build.skillPriorities[0].order).toEqual(['Q', 'E', 'W'])
    // The site has no summoner spells: OP.GG's (the ones Mayhem has) are used.
    expect(result.build.summonerSpells.map((s) => s.ids)).toEqual([[4, 6]])
    // The dataset's combo with the page's note.
    expect(result.combos).toEqual([
      expect.objectContaining({ id: 1, augmentIds: [1105], note: null, rating: null }),
    ])
    expect(result.overall).toEqual([{ id: 1105, pickRate: 0.25, tier: 1, label: 'S-' }])
    // Nothing else of OP.GG's: only the build, for its spells.
    expect(stats.opgg.getAugments).not.toHaveBeenCalled()
    expect(stats.opgg.getChampionTiers).not.toHaveBeenCalled()
  })

  it('adds arammayhem.com’s combos, with their notes, to OP.GG’s data only when the player turned that on', async () => {
    const raw = [{ ...RAW_COMBOS[0], slug: 'morgana-ocean-soul-1' }]
    const on = setup({
      opggCombos: true,
      stats: { arammayhem: { getCombos: vi.fn(async () => raw) } },
    })
    const result = await on.service.getMayhemChampion(25)
    expect(result).toMatchObject({ source: 'opgg', unavailable: [] })
    expect(result.combos[0]).toMatchObject({ note: 'CC a group first.', rating: 'A' })
    // OP.GG's own augments and build are untouched.
    expect(result.augments[0]).toMatchObject({ id: 1105, tier: 0 })

    // A failing combo source does not hide OP.GG's data.
    const broken = setup({
      opggCombos: true,
      stats: { arammayhem: { getCombos: vi.fn(async () => Promise.reject(new Error('down'))) } },
    })
    const partial = await broken.service.getMayhemChampion(25)
    expect(partial).toMatchObject({ ok: true, combos: null, unavailable: ['combos'] })
    expect(partial.augments).not.toBeNull()
  })

  it('shows a combo’s note from the champion page', async () => {
    const raw = [{ ...RAW_COMBOS[0], slug: 'morgana-ocean-soul-1' }]
    const { service } = setup({
      source: 'arammayhem',
      stats: { arammayhem: { getCombos: vi.fn(async () => raw) } },
    })
    const result = await service.getMayhemChampion(25)
    expect(result.combos[0]).toMatchObject({ note: 'CC a group first.', rating: 'A' })
  })

  it('adds the players’ combos for the champion, and keeps the curated ones if they fail', async () => {
    const community = [
      {
        id: 'abc',
        championKey: 'Morgana',
        augments: [{ slug: 'ocean_soul', names: { 'zh-CN': '海洋龙魂' } }],
        name: 'Soak',
        description: 'Fun',
        upvotes: 4,
        url: 'https://arammayhem.com/build/morgana/',
      },
      { ...RAW_COMBOS[1], id: 'other', name: null, description: null, upvotes: 9, url: '' },
    ]
    const { service } = setup({
      source: 'arammayhem',
      stats: { arammayhem: { getCommunityCombos: vi.fn(async () => community) } },
    })
    const result = await service.getMayhemChampion(25)
    expect(result.combos.map((c) => c.id)).toEqual([1, 'community:abc'])
    expect(result.combos[1]).toMatchObject({
      source: 'community',
      title: 'Soak',
      upvotes: 4,
      note: 'Fun',
    })
    const failing = setup({
      source: 'arammayhem',
      stats: {
        arammayhem: { getCommunityCombos: vi.fn(async () => Promise.reject(new Error('x'))) },
      },
    })
    expect((await failing.service.getMayhemChampion(25)).combos.map((c) => c.id)).toEqual([1])
  })

  it('lets the request choose the source over the setting', async () => {
    const { service, stats } = setup({ source: 'opgg' })
    expect(await service.getMayhemChampion(25, 'arammayhem')).toMatchObject({
      source: 'arammayhem',
    })
    expect(stats.opgg.getAugments).not.toHaveBeenCalled()
  })

  it('takes the augments and the build from different sites when the player chose so', async () => {
    // OP.GG's augments with arammayhem.com's build (and OP.GG's spells for it)
    const a = setup({ source: 'opgg', buildSource: 'arammayhem' })
    const first = await a.service.getMayhemChampion(25)
    expect(first).toMatchObject({ ok: true, source: 'opgg', buildSource: 'arammayhem' })
    expect(first.augments.map((x) => x.id)).toEqual([1105, 1152, 5000])
    expect(first.build.coreItems.map((o) => o.ids)).toEqual([[2503, 3010]])
    expect(first.build.summonerSpells.map((s) => s.ids)).toEqual([[4, 6]])
    // arammayhem.com's augments with OP.GG's build
    const b = setup({ source: 'arammayhem', buildSource: 'opgg' })
    const second = await b.service.getMayhemChampion(25)
    expect(second).toMatchObject({ ok: true, source: 'arammayhem', buildSource: 'opgg' })
    expect(second.augments.map((x) => x.id)).toEqual([1105])
    expect(second.build.games).toBe(BUILD.games)
  })

  it('gives only the build from a chosen site, without touching the augments', async () => {
    const { service, stats } = setup({ source: 'opgg' })
    const result = await service.getMayhemBuild(25, 'arammayhem')
    expect(result).toMatchObject({ ok: true, source: 'arammayhem' })
    expect(result.build.coreItems.map((o) => o.ids)).toEqual([[2503, 3010]])
    expect(stats.opgg.getAugments).not.toHaveBeenCalled()
    expect((await service.getMayhemBuild(25)).source).toBe('opgg') // the player's choice
  })

  it('lists the champions arammayhem.com has a page for when that is the source', async () => {
    const { service } = setup({ source: 'arammayhem' })
    expect(await service.getMayhemTiers()).toMatchObject({
      ok: true,
      tiers: [{ championId: 25 }],
    })
  })

  it('leaves out spell pairs Mayhem cannot use, without changing the cached build', async () => {
    const { service } = setup()
    const result = await service.getMayhemChampion(25)
    expect(result.build.summonerSpells.map((s) => s.ids)).toEqual([[4, 6]])
    expect(BUILD.summonerSpells).toHaveLength(2) // the shared object was copied, not edited
    // With the client's spell list unavailable nothing is dropped.
    const { service: unknown } = setup({ gameData: { spellsForMode: vi.fn(async () => []) } })
    expect((await unknown.getMayhemChampion(25)).build.summonerSpells).toHaveLength(2)
  })

  it('still shows what loaded when one part fails, and says which part is missing', async () => {
    const { service } = setup({
      stats: {
        opgg: { getBuild: vi.fn().mockRejectedValue(new StatsError('x', { code: 'NETWORK' })) },
      },
    })
    const result = await service.getMayhemChampion(25)
    expect(result).toMatchObject({ ok: true, build: null })
    expect(result.augments).toHaveLength(3)
    expect(result.unavailable).toEqual(['build'])
  })

  it('reads combos as unavailable, not empty, when arammayhem.com’s combos or the client’s lists are missing', async () => {
    const { service } = setup({
      source: 'arammayhem',
      gameData: { augments: vi.fn(async () => []) },
    })
    expect(await service.getMayhemChampion(25)).toMatchObject({
      combos: null,
      augments: null,
      unavailable: expect.arrayContaining(['combos', 'augments']),
    })
  })

  it('leaves the tier empty for a champion that is not in the tier list', async () => {
    const { service } = setup()
    expect(await service.getMayhemChampion(26)).toMatchObject({ tier: { tier: 3, rank: 72 } })
    const { service: other } = setup({
      stats: { opgg: { getChampionTiers: vi.fn(async () => [TIERS[0]]) } },
    })
    expect(await other.getMayhemChampion(25)).toMatchObject({ tier: null, unavailable: [] })
  })

  it('fails with a plain message, without the cause, when nothing could be loaded', async () => {
    const down = () =>
      vi.fn().mockRejectedValue(new StatsError('secret detail', { code: 'TIMEOUT' }))
    const { service } = setup({
      stats: {
        opgg: { getBuild: down(), getAugments: down(), getChampionTiers: down() },
      },
    })
    expect(await service.getMayhemChampion(25)).toEqual({
      ok: false,
      error: { code: 'TIMEOUT', message: 'Could not reach the stats site.' },
    })
    expect(await service.getMayhemTiers()).toMatchObject({
      ok: false,
      error: { code: 'TIMEOUT' },
    })
  })

  it('rejects a bad champion id without asking anyone', async () => {
    const { service, stats, gameData } = setup()
    for (const bad of [0, -3, 1.5, '25', null, undefined, 1e9, { id: 25 }]) {
      expect(await service.getMayhemChampion(bad)).toMatchObject({
        ok: false,
        error: { code: 'INVALID_INPUT' },
      })
    }
    expect(stats.opgg.getBuild).not.toHaveBeenCalled()
    expect(stats.arammayhem.getCombos).not.toHaveBeenCalled()
    expect(gameData.augments).not.toHaveBeenCalled()
  })

  it('returns the tier list', async () => {
    const { service } = setup()
    expect(await service.getMayhemTiers()).toEqual({ ok: true, tiers: TIERS })
  })
})

describe('a champion’s build in a mode', () => {
  const RIFT = {
    championId: 22,
    games: 50,
    positions: [
      { position: 'ADC', roleRate: 0.85 },
      { position: 'MID', roleRate: 0.1 },
    ],
    summonerSpells: [spellOption([3, 4]), spellOption([4, 7]), spellOption([4, 99])],
  }

  it('gives the build for a role on Summoner’s Rift, with the spells the mode has', async () => {
    const { service, stats, gameData } = setup({
      stats: { opgg: { getBuild: vi.fn(async () => RIFT) } },
      gameData: { spellsForMode: vi.fn(async () => [1, 3, 4, 7, 11]) },
    })
    const result = await service.getChampionBuild({
      championId: 22,
      mode: 'rift',
      position: 'support',
    })
    expect(stats.opgg.getBuild).toHaveBeenCalledWith(22, { mode: 'ranked', position: 'support' })
    expect(gameData.spellsForMode).toHaveBeenCalledWith('CLASSIC')
    expect(result).toMatchObject({ ok: true, mode: 'rift', position: 'support' })
    // Exhaust (3) is a Rift spell and stays; a spell the mode does not have (99) goes
    expect(result.build.summonerSpells.map((o) => o.ids)).toEqual([
      [3, 4],
      [4, 7],
    ])
  })

  it('uses the champion’s most played role when none is given', async () => {
    const { service, stats } = setup({ stats: { opgg: { getBuild: vi.fn(async () => RIFT) } } })
    const result = await service.getChampionBuild({ championId: 22, mode: 'rift' })
    expect(stats.opgg.getBuild.mock.calls.map(([, o]) => o)).toEqual([
      { mode: 'ranked', position: 'top' }, // only to learn the roles
      { mode: 'ranked', position: 'adc' },
    ])
    expect(result).toMatchObject({ ok: true, position: 'adc' })
    expect(result.positions[0].position).toBe('ADC')
  })

  it('needs no role for ARAM or URF', async () => {
    const { service, stats } = setup({ stats: { opgg: { getBuild: vi.fn(async () => RIFT) } } })
    await service.getChampionBuild({ championId: 22, mode: 'aram' })
    await service.getChampionBuild({ championId: 22, mode: 'urf' })
    expect(stats.opgg.getBuild.mock.calls.map(([, o]) => o)).toEqual([
      { mode: 'aram', position: null },
      { mode: 'urf', position: null },
    ])
  })

  it.each([
    ['no champion', { mode: 'aram' }],
    ['Mayhem (it has its own call)', { championId: 22, mode: 'mayhem' }],
    ['an unknown mode', { championId: 22, mode: 'arena' }],
    ['a role in ARAM', { championId: 22, mode: 'aram', position: 'top' }],
    ['a role that is not one', { championId: 22, mode: 'rift', position: '../x' }],
    ['nothing', undefined],
  ])('refuses %s without asking the site', async (_, request) => {
    const { service, stats } = setup()
    expect(await service.getChampionBuild(request)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' },
    })
    expect(stats.opgg.getBuild).not.toHaveBeenCalled()
  })

  it('says so plainly when the site cannot be reached', async () => {
    const { service } = setup({
      stats: {
        opgg: {
          getBuild: vi.fn(async () => {
            throw new StatsError('x', { code: 'NETWORK' })
          }),
        },
      },
    })
    expect(await service.getChampionBuild({ championId: 22, mode: 'aram' })).toEqual({
      ok: false,
      error: { code: 'NETWORK', message: 'Could not reach the stats site.' },
    })
  })
})
