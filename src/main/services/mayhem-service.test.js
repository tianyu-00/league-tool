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
const TIERS = [
  { championId: 26, tier: 3, rank: 72 },
  { championId: 25, tier: 1, rank: 6 },
]

function setup({ stats = {}, gameData = {} } = {}) {
  const deps = {
    stats: {
      opgg: {
        getBuild: vi.fn(async () => BUILD),
        getAugments: vi.fn(async () => AUGMENT_STATS),
        getChampionTiers: vi.fn(async () => TIERS),
        ...stats.opgg,
      },
      arammayhem: { getCombos: vi.fn(async () => RAW_COMBOS), ...stats.arammayhem },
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
  it('combines the build, augments with their rarity, the champion’s combos and its tier', async () => {
    const { service } = setup()
    const result = await service.getMayhemChampion(25)
    expect(result).toEqual({
      ok: true,
      championId: 25,
      tier: { tier: 1, rank: 6 },
      build: { ...BUILD, summonerSpells: [spellOption([4, 6])] },
      augments: [
        { id: 1105, tier: 0, score: 90, pickRate: 0.05, rarity: 'prismatic' },
        { id: 1152, tier: 2, score: 70, pickRate: 0.03, rarity: null },
        { id: 5000, tier: 5, score: 10, pickRate: 0.001, rarity: null },
      ],
      // Only Morgana's combo, with its augment matched to the client's id.
      combos: [
        {
          id: 1,
          championId: 25,
          augmentIds: [1105],
          tags: ['strong'],
          url: 'https://arammayhem.com/combo/morgana-ocean-soul-1/',
        },
      ],
      unavailable: [],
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
        arammayhem: { getCombos: vi.fn().mockRejectedValue(new StatsError('x', { code: 'HTTP' })) },
      },
    })
    const result = await service.getMayhemChampion(25)
    expect(result).toMatchObject({ ok: true, build: null, combos: null })
    expect(result.augments).toHaveLength(3)
    expect(result.unavailable.sort()).toEqual(['build', 'combos'])
  })

  it('reads combos as unavailable, not empty, when the client’s lists are not loaded', async () => {
    const { service } = setup({ gameData: { augments: vi.fn(async () => []) } })
    expect(await service.getMayhemChampion(25)).toMatchObject({
      combos: null,
      unavailable: ['combos'],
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
        arammayhem: { getCombos: down() },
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
