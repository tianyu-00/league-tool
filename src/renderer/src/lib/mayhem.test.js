import { describe, expect, it } from 'vitest'
import {
  augmentTierLabel,
  comboTag,
  followChampion,
  groupAugments,
  percent,
  searchChampions,
  sortCombos,
} from './mayhem.js'

const augment = (id, rarity, tier = 1) => ({ id, rarity, tier, score: 50, pickRate: 0.01 })

describe('groupAugments', () => {
  const augments = [
    augment(1, 'prismatic', 0),
    augment(2, 'gold'),
    augment(3, 'silver'),
    augment(4, 'prismatic'),
    augment(5, null), // an event augment: in no column
    augment(6, 'prismatic'),
    augment(7, 'gold'),
  ]

  it('splits by rarity in the client’s order, keeping the best-first order inside each', () => {
    const groups = groupAugments(augments, 10)
    expect(groups.map((g) => g.rarity.id)).toEqual(['silver', 'gold', 'prismatic'])
    expect(groups.map((g) => g.shown.map((a) => a.id))).toEqual([[3], [2, 7], [1, 4, 6]])
  })

  it('cuts each column to the limit but still counts them all', () => {
    const [, gold, prismatic] = groupAugments(augments, 2)
    expect(prismatic.shown.map((a) => a.id)).toEqual([1, 4])
    expect(prismatic.total).toBe(3)
    expect(gold.total).toBe(2)
    expect(groupAugments([], 5).every((g) => g.total === 0 && g.shown.length === 0)).toBe(true)
  })
})

describe('followChampion', () => {
  const start = { selected: null, seen: null }

  it('shows the champion in champion select, and again after each swap', () => {
    let state = followChampion(start, 26)
    expect(state).toEqual({ selected: 26, seen: 26 })
    state = followChampion(state, 89) // bench swap
    expect(state.selected).toBe(89)
    state = followChampion(state, 26)
    expect(state.selected).toBe(26)
  })

  it('lets a manual pick stand until the champion changes, and keeps it after the end', () => {
    const following = followChampion(start, 26)
    const picked = { ...following, selected: 99 } // the player chose another champion
    expect(followChampion(picked, 26)).toBe(picked) // nothing changed: same object, pick kept
    expect(followChampion(picked, 89).selected).toBe(89) // a swap takes over
    const over = followChampion(picked, null) // champion select ended
    expect(over.selected).toBe(99)
    expect(followChampion(over, null)).toBe(over)
  })

  it('shows nothing before a champion is assigned, and keeps a pick made outside champion select', () => {
    expect(followChampion(start, null)).toBe(start)
    const picked = { selected: 51, seen: null }
    expect(followChampion(picked, null)).toBe(picked)
  })
})

describe('sortCombos', () => {
  it('puts the best-regarded combos first, then untagged ones, then traps, keeping ties in order', () => {
    const combos = [
      { id: 1, tags: [] },
      { id: 2, tags: ['trap'] },
      { id: 3, tags: ['strong'] },
      { id: 4, tags: ['entertainment', 'god'] }, // the best tag decides
      { id: 5, tags: ['strong'] },
      { id: 6, tags: ['newTag'] }, // unknown tags count as untagged
    ]
    expect(sortCombos(combos).map((c) => c.id)).toEqual([4, 3, 5, 1, 6, 2])
    expect(combos.map((c) => c.id)).toEqual([1, 2, 3, 4, 5, 6]) // the input is left alone
  })
})

describe('labels', () => {
  it('calls the best augment tier OP and the rest by number', () => {
    expect([0, 1, 5].map(augmentTierLabel)).toEqual(['OP', '1', '5'])
  })

  it('shows unknown combo tags as they are, and never reads a tag from the prototype', () => {
    expect(comboTag('trap').label).toBe('Trap')
    expect(comboTag('newTag').label).toBe('newTag')
    expect(comboTag('constructor').label).toBe('constructor')
  })

  it('formats rates', () => {
    expect(percent(0.0512)).toBe('5.1%')
    expect(percent(null)).toBe('–')
  })
})

describe('searchChampions', () => {
  const names = { 1: '安妮', 2: '艾希', 3: '厄运小姐', 4: '卡兹克' }
  const aliases = { 1: 'Annie', 2: 'Ashe', 3: 'MissFortune', 4: 'Khazix' }
  const ids = [1, 2, 3, 4]

  it('finds a champion by its name or its English key, in any case, with or without spaces', () => {
    expect(searchChampions(ids, names, aliases, '')).toEqual(ids)
    expect(searchChampions(ids, names, aliases, '厄运')).toEqual([3])
    expect(searchChampions(ids, names, aliases, 'miss fortune')).toEqual([3])
    expect(searchChampions(ids, names, aliases, "KHA'ZIX")).toEqual([4])
    expect(searchChampions(ids, names, aliases, 'zzz')).toEqual([])
  })

  it('lists names that start with the text before names that only contain it', () => {
    const more = { ...aliases, 5: 'Nami', 6: 'Annie' }
    const all = { ...names, 5: 'Nami', 6: 'Annie' }
    // Annie comes first in the list but only contains "n"; Nami starts with it.
    expect(searchChampions([6, 5], all, more, 'n')).toEqual([5, 6])
  })
})
