import { describe, expect, it } from 'vitest'
import { mapCombos } from './combos.js'

// The client's lists (ids invented; names and internal names as the client spells them).
const CHAMPIONS = [
  { id: 25, alias: 'Morgana' },
  { id: 223, alias: 'TahmKench' },
]
const combo = (id, championKey, augments, tags = ['strong']) => ({
  id,
  championKey,
  augments: augments.map(([slug, names]) => ({ slug, names })),
  tags,
  url: null,
})
const OCEAN = ['ocean_soul', { en: 'Ocean Soul', 'zh-CN': '海洋龙魂', 'ko-KR': '바다의 영혼' }]
const QUEST = [
  'quest_steel_your_heart',
  { en: 'Quest: Steel Your Heart', 'zh-CN': '任务：钢化你心' },
]

describe('mapCombos', () => {
  const augments = [
    { id: 1105, nameId: 'ARAM_OceanSoul', name: '海洋龙魂' },
    // The client names this one without "Quest:", so only its internal name matches the slug.
    { id: 1152, nameId: 'ARAM_Quest_SteelYourHeart', name: '钢化你心' },
  ]

  it('matches the site names to the client in any of the client languages', () => {
    const korean = [{ id: 1105, nameId: 'ARAM_OceanSoul', name: '바다의 영혼' }]
    for (const list of [augments, korean]) {
      const { combos, dropped } = mapCombos([combo(1, 'Morgana', [OCEAN])], {
        augments: list,
        champions: CHAMPIONS,
      })
      expect(dropped).toBe(0)
      expect(combos).toEqual([
        { id: 1, championId: 25, augmentIds: [1105], tags: ['strong'], url: null },
      ])
    }
  })

  it('falls back to the internal name, and matches champion keys without regard to case', () => {
    const { combos } = mapCombos([combo(2, 'tahmkench', [OCEAN, QUEST])], {
      augments,
      champions: CHAMPIONS,
    })
    expect(combos).toMatchObject([{ championId: 223, augmentIds: [1105, 1152] }])
  })

  it('drops combos whose champion or augment the client does not have, and counts them', () => {
    const { combos, dropped } = mapCombos(
      [
        combo(3, 'Morgana', [OCEAN]),
        combo(4, 'Morgana', [OCEAN, ['not_in_client', { en: 'Not In Client' }]]),
        combo(5, 'Mel', [OCEAN]),
      ],
      { augments, champions: CHAMPIONS },
    )
    expect(combos.map((c) => c.id)).toEqual([3])
    expect(dropped).toBe(2)
  })

  it('does not guess between two augments with the same name', () => {
    const twins = [
      { id: 1105, nameId: 'ARAM_OceanSoul', name: '海洋龙魂' },
      { id: 1106, nameId: 'ARAM_OceanSoulTwo', name: '海洋龙魂' },
    ]
    const { combos, dropped } = mapCombos([combo(6, 'Morgana', [OCEAN])], {
      augments: twins,
      champions: CHAMPIONS,
    })
    // The name is ambiguous; the internal name (`ocean_soul`) settles it.
    expect(combos).toMatchObject([{ augmentIds: [1105] }])
    expect(dropped).toBe(0)
    const noHelp = mapCombos([combo(7, 'Morgana', [['other', { 'zh-CN': '海洋龙魂' }]])], {
      augments: twins,
      champions: CHAMPIONS,
    })
    expect(noHelp).toEqual({ combos: [], dropped: 1 })
  })
})
