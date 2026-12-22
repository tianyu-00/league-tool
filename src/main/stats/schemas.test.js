import { describe, expect, it } from 'vitest'
import {
  arenaChampionSchema,
  arenaTiersSchema,
  augmentsResponseSchema,
  buildResponseSchema,
  combosResponseSchema,
  communityCombosSchema,
  tiersResponseSchema,
} from './schemas.js'

// Shapes as the live sites serve them (docs/stats-sources.md), trimmed; counts and ids from
// Ashe on patch 26.23 where known.
const SKILL = ['Q', 'W', 'E', 'W', 'W', 'R', 'W', 'Q', 'W', 'Q', 'R', 'Q', 'Q', 'E', 'E']
const option = (ids, play, win) => ({ ids, play, win, pick_rate: 0.1 })

const RAW_BUILD = {
  data: {
    summary: {
      id: 22,
      is_rotation: false,
      average_stats: { play: 128287, win_rate: 0.521027, pick_rate: 0.124909 },
      positions: [
        { name: 'MID', stats: { role_rate: 0.1 } },
        { name: 'ADC', stats: { role_rate: 0.85 } },
      ],
    },
    summoner_spells: [
      { ids: [4, 7], win: 9491, play: 18118, pick_rate: 0.1485 },
      { ids: [4, 6], win: 35351, play: 66905, pick_rate: 0.5483 },
      { ids: [4, 0], win: 0, play: 5, pick_rate: 0 }, // not a spell id: row skipped
    ],
    starter_items: [{ ids: [1038, 2003, 2003], play: 40099, win: 21951, pick_rate: 0.3271 }],
    core_items: [3, 5, 1, 7, 2, 6, 4].map((n) => option([3000 + n], n * 100, n * 50)),
    mythic_items: [],
    boots: [{ ids: [3006], play: 83557, win: 45593, pick_rate: 0.7568 }],
    last_items: [{ ids: [3085], play: 62952, win: 34865, pick_rate: 0.5121 }],
    rune_pages: [{ id: 8008, play: 64552 }],
    runes: [
      // a page: 4 runes of the main tree, 2 of the second tree, 3 shards (Ashe, ranked ADC shape)
      {
        id: 8008,
        primary_page_id: 8000,
        primary_rune_ids: [8008, 8009, 9104, 8017],
        secondary_page_id: 8300,
        secondary_rune_ids: [8345, 8410],
        stat_mod_ids: [5005, 5008, 5011],
        play: 83902,
        win: 41091,
        pick_rate: 0.4953,
      },
      {
        id: 8008,
        primary_page_id: 8000,
        primary_rune_ids: [8008, 8009, 9103, 8017],
        secondary_page_id: 8300,
        secondary_rune_ids: [8321, 8410],
        stat_mod_ids: [5005, 5008, 5011],
        play: 19798,
        win: 9978,
        pick_rate: 0.1251,
      },
      { id: 1, play: 5 }, // not a page: skipped
    ],
    skill_masteries: [{ ids: ['W', 'Q', 'E'], play: 65601, win: 35346, pick_rate: 0.7063 }],
    skills: [
      { order: SKILL, play: 31679, win: 17377, pick_rate: 0.3411 },
      { order: ['Q', 'W', 'E'], play: 9999, win: 1, pick_rate: 0.9 }, // not 15 levels: skipped
    ],
  },
}

describe('OP.GG build', () => {
  const build = buildResponseSchema.parse(RAW_BUILD)

  it('is normalised: best first, win rates computed, bad rows skipped', () => {
    expect(build.championId).toBe(22)
    expect(build.games).toBe(128287)
    expect(build.summonerSpells.map((s) => s.ids)).toEqual([
      [4, 6],
      [4, 7],
    ])
    expect(build.summonerSpells[0]).toEqual({
      ids: [4, 6],
      games: 66905,
      pickRate: 0.5483,
      winRate: 35351 / 66905,
    })
    expect(build.skillOrders).toEqual([
      { order: SKILL, games: 31679, pickRate: 0.3411, winRate: 17377 / 31679 },
    ])
    expect(build.skillPriorities[0].order).toEqual(['W', 'Q', 'E'])
  })

  it('has the rune pages as nine ids in the order the client takes, most played first', () => {
    expect(build.runePages).toHaveLength(2)
    expect(build.runePages[0]).toEqual({
      primaryStyleId: 8000,
      subStyleId: 8300,
      perkIds: [8008, 8009, 9104, 8017, 8345, 8410, 5005, 5008, 5011],
      games: 83902,
      pickRate: 0.4953,
      winRate: 41091 / 83902,
    })
    expect(build.runePages[1].perkIds[2]).toBe(9103)
  })

  it('lists the roles the champion is played in, the most played first', () => {
    expect(build.positions).toEqual([
      { position: 'ADC', roleRate: 0.85 },
      { position: 'MID', roleRate: 0.1 },
    ])
  })

  it('keeps every option of a group, most played first, up to a bound', () => {
    expect(build.coreItems.map((o) => o.ids[0])).toEqual([3007, 3006, 3005, 3004, 3003, 3002, 3001])
    const many = {
      data: {
        ...RAW_BUILD.data,
        core_items: Array.from({ length: 60 }, (_, i) => option([4000 + i], 1000 - i, 500)),
      },
    }
    const capped = buildResponseSchema.parse(many).coreItems
    expect(capped).toHaveLength(50)
    expect(capped[0].ids[0]).toBe(4000) // the most played are the ones kept
  })

  it('rejects a response without a champion, and reads a missing group as empty', () => {
    expect(buildResponseSchema.safeParse({ data: { summary: {} } }).success).toBe(false)
    const bare = buildResponseSchema.parse({ data: { summary: { id: 22 } } })
    expect(bare).toMatchObject({ games: 0, coreItems: [], skillOrders: [] })
  })
})

describe('OP.GG augments and tiers', () => {
  it('orders augments best first and turns the percentage into a fraction; no win rate', () => {
    const raw = {
      data: [
        { id: 1071, tier: 1, performance: 70, popular: 3.05 },
        { id: 2087, tier: 0, performance: 91.8, popular: 1.37 },
        { id: 3131, tier: 0, performance: 86.7, popular: 2.02, win_rate: 0.6 },
        { id: 'x', tier: 0 }, // bad row skipped
      ],
    }
    const augments = augmentsResponseSchema.parse(raw)
    expect(augments.map((a) => a.id)).toEqual([2087, 3131, 1071])
    expect(augments[0]).toEqual({ id: 2087, tier: 0, score: 91.8, pickRate: 0.0137 })
    expect(augments.every((a) => !('winRate' in a) && !('win_rate' in a))).toBe(true)
  })

  it('fails when no row is usable, which means the shape changed', () => {
    expect(
      augmentsResponseSchema.safeParse({ data: [{ augment: 1 }, { augment: 2 }] }).success,
    ).toBe(false)
    expect(augmentsResponseSchema.parse({ data: [] })).toEqual([])
    const tiers = tiersResponseSchema.parse({
      data: [
        { champion_id: 17, id: 17, tier: 1, rank: 2 },
        { champion_id: 4, id: 4, tier: 1, rank: 1 },
      ],
    })
    expect(tiers).toEqual([
      { championId: 4, tier: 1, rank: 1 },
      { championId: 17, tier: 1, rank: 2 },
    ])
  })
})

describe('arammayhem.com combos', () => {
  const row = (extra) => ({
    comboId: 652,
    slug: 'morgana-ocean-soul',
    championId: 'Morgana',
    augmentIds: ['ocean_soul', 'shrink_engine'],
    augmentNames: [
      { en: 'Ocean Soul', 'zh-CN': '海洋龙魂' },
      { en: 'Shrink Engine', 'zh-CN': '缩小引擎' },
    ],
    types: ['strong'],
    url: 'https://arammayhem.com/combo/morgana-ocean-soul-652/',
    ...extra,
  })

  it('pairs each augment slug with its names and keeps only links to arammayhem.com', () => {
    const [combo, other] = combosResponseSchema.parse({
      rows: [row(), row({ comboId: 1, url: 'https://evil.example/combo/' })],
    })
    expect(combo).toEqual({
      id: 652,
      slug: 'morgana-ocean-soul',
      championKey: 'Morgana',
      augments: [
        { slug: 'ocean_soul', names: { en: 'Ocean Soul', 'zh-CN': '海洋龙魂' } },
        { slug: 'shrink_engine', names: { en: 'Shrink Engine', 'zh-CN': '缩小引擎' } },
      ],
      tags: ['strong'],
      url: 'https://arammayhem.com/combo/morgana-ocean-soul-652/',
    })
    expect(other.url).toBeNull()
  })

  it('reads only the players’ combos of the combo index, with their augment names', () => {
    const card = (extra = {}) => ({
      source: 'community',
      id: 'abc-1',
      championId: 'Yasuo',
      augmentId: 'mystic_punch',
      extraAugmentIds: ['adapt'],
      comboName: ' infinite q ',
      description: null,
      englishDescription: 'Shield loop',
      upvoteCount: 5,
      ...extra,
    })
    const parsed = communityCombosSchema.parse({
      augments: [
        { id: 'mystic_punch', name: '神秘拳', englishName: 'Mystic Punch' },
        { id: 'adapt', name: '适应', englishName: 'ADAPt' },
      ],
      cards: [
        card(),
        { ...card({ id: 'curated-1' }), source: 'curated' },
        card({ id: 'bad', championId: '../x' }),
        'junk',
      ],
    })
    expect(parsed).toEqual([
      {
        id: 'abc-1',
        championKey: 'Yasuo',
        augments: [
          { slug: 'mystic_punch', names: { en: 'Mystic Punch', local: '神秘拳' } },
          { slug: 'adapt', names: { en: 'ADAPt', local: '适应' } },
        ],
        name: 'infinite q',
        description: 'Shield loop',
        upvotes: 5,
        url: 'https://arammayhem.com/build/yasuo/',
      },
    ])
  })

  it('skips a combo without augments', () => {
    const parsed = combosResponseSchema.parse({
      rows: [row(), row({ comboId: 2, augmentIds: [] })],
    })
    expect(parsed.map((c) => c.id)).toEqual([652])
  })
})

describe('OP.GG Arena', () => {
  // Aatrox on patch 16.24, trimmed (counts as the live API serves them).
  const place = (play, win, totalPlace, firstPlace) => ({
    play,
    win,
    total_place: totalPlace,
    first_place: firstPlace,
  })
  const RAW = {
    data: {
      summary: {
        id: 266,
        average_stats: {
          ...place(33855, 15493, 124274, 4480),
          pick_rate: 0.073,
          ban_rate: 0.0935,
          tier_data: { tier: 4, rank: 125, rank_prev: 125 },
        },
      },
      core_items: [{ ids: [226333, 222517], ...place(528, 229, 1925, 46), pick_rate: 0.0273 }],
      boots: [{ ids: [223008], ...place(8288, 3168, 32702, 727), pick_rate: 0.4459 }],
      prism_items: [
        { ids: [447103], ...place(9514, 4807, 33367, 1304), pick_rate: 0.2675 },
        { ids: [999], ...place(0, 0, 0, 0), pick_rate: 0 }, // never played: left out
      ],
      skills: [{ order: SKILL, ...place(16418, 9594, 51172, 2761), pick_rate: 0.71 }],
      skill_masteries: [
        { ids: ['Q', 'E', 'W'], ...place(21924, 12800, 68387, 3726), pick_rate: 0.95 },
      ],
      augment_group: [
        {
          rarity: 1,
          augments: [
            { id: 82, ...place(1781, 922, 6168, 245), pick_rate: 0.0934 },
            { id: 138, ...place(2129, 1061, 7560, 260), pick_rate: 0.1117 },
          ],
        },
        { rarity: 8, augments: [{ id: 5, ...place(10, 5, 30, 1), pick_rate: 0.5 }] },
        { rarity: 99, augments: [{ id: 6, ...place(10, 5, 30, 1), pick_rate: 0.5 }] }, // unknown rarity
      ],
      synergies: [{ champion_id: 875, ...place(930, 433, 3367, 147), pick_rate: 0.0139 }],
    },
  }

  it('turns a champion’s page into placements, a build, augments by pick rate and teammates', () => {
    const arena = arenaChampionSchema.parse(RAW)
    expect(arena).toMatchObject({
      championId: 266,
      games: 33855,
      tier: { tier: 4, rank: 125 },
      pickRate: 0.073,
      banRate: 0.0935,
    })
    expect(arena.avgPlace).toBeCloseTo(3.67, 2)
    expect(arena.firstRate).toBeCloseTo(0.1323, 3)
    expect(arena.winRate).toBeCloseTo(0.4576, 3)
    // Prismatic items are the build's "last items"; each option knows its own placement.
    expect(arena.build.lastItems).toHaveLength(1)
    expect(arena.build.lastItems[0]).toMatchObject({ ids: [447103], pickRate: 0.2675 })
    expect(arena.build.lastItems[0].avgPlace).toBeCloseTo(3.507, 2)
    expect(arena.build.summonerSpells).toEqual([])
    expect(arena.build.runePages).toEqual([])
    expect(arena.build.skillPriorities[0].order).toEqual(['Q', 'E', 'W'])
    // Best pick rate first within a rarity; a rarity the app does not know is left out.
    expect(arena.augments.map((a) => [a.id, a.rarity])).toEqual([
      [138, 'silver'],
      [82, 'silver'],
      [5, 'prismatic'],
    ])
    expect(arena.synergies[0]).toMatchObject({ championId: 875, games: 930 })
  })

  it('has no tier or placement for a champion without games', () => {
    const arena = arenaChampionSchema.parse({
      data: { summary: { id: 1, average_stats: null } },
    })
    expect(arena).toMatchObject({ tier: null, avgPlace: null, games: 0 })
    expect(arena.augments).toEqual([])
  })

  it('lists the tier list best first and leaves out champions without data', () => {
    const tiers = arenaTiersSchema.parse({
      data: [
        { id: 3, average_stats: { tier_data: { tier: 2, rank: 30 } } },
        { id: 60086, average_stats: null }, // a removed variant
        { id: 14, average_stats: { tier_data: { tier: 1, rank: 1 } } },
      ],
    })
    expect(tiers).toEqual([
      { championId: 14, tier: 1, rank: 1 },
      { championId: 3, tier: 2, rank: 30 },
    ])
  })
})
