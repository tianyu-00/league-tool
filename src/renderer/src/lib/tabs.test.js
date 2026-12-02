import { describe, expect, it } from 'vitest'
import { MAX_TABS, SELF, initialTabs, tabsReducer } from './tabs.js'

const OWN = 'own-puuid'
const open = (state, puuid) => tabsReducer(state, { type: 'open', puuid, ownPuuid: OWN })
const ids = (state) => state.tabs.map((t) => t.id)

describe('player tabs', () => {
  it('starts with your own tab only', () => {
    expect(initialTabs()).toEqual({ tabs: [{ id: SELF, puuid: null, player: null }], active: SELF })
  })

  it('opens a new tab per player and switches to an existing one instead of duplicating', () => {
    let s = open(initialTabs(), 'a')
    s = open(s, 'b')
    expect(ids(s)).toEqual([SELF, 'a', 'b'])
    expect(s.active).toBe('b')
    s = open(s, 'a')
    expect(ids(s)).toEqual([SELF, 'a', 'b'])
    expect(s.active).toBe('a')
  })

  it('opening yourself (or nobody) goes to your own tab', () => {
    const s = open(open(initialTabs(), 'a'), OWN)
    expect(s.active).toBe(SELF)
    expect(open(s, null).active).toBe(SELF)
    expect(ids(s)).toEqual([SELF, 'a'])
  })

  it('closes a tab and moves to its left neighbour; your own tab cannot be closed', () => {
    let s = open(open(open(initialTabs(), 'a'), 'b'), 'c')
    s = tabsReducer(s, { type: 'select', id: 'b' })
    s = tabsReducer(s, { type: 'close', id: 'b' })
    expect(ids(s)).toEqual([SELF, 'a', 'c'])
    expect(s.active).toBe('a')
    s = tabsReducer(s, { type: 'close', id: 'c' }) // not active: active stays
    expect(s.active).toBe('a')
    expect(tabsReducer(s, { type: 'close', id: SELF })).toBe(s)
  })

  it(`keeps at most ${MAX_TABS} tabs by closing the oldest other player`, () => {
    let s = initialTabs()
    for (let i = 1; i <= MAX_TABS; i++) s = open(s, `p${i}`)
    expect(s.tabs).toHaveLength(MAX_TABS)
    expect(ids(s)[1]).toBe('p2') // p1 was the oldest
    expect(ids(s)[0]).toBe(SELF)
    expect(s.active).toBe(`p${MAX_TABS}`)
  })

  it('stores the loaded player for the tab label, and reset() closes everything but your tab', () => {
    let s = open(initialTabs(), 'a')
    const player = { gameName: 'A', tagLine: 'EUW', profileIconId: 1 }
    s = tabsReducer(s, { type: 'loaded', id: 'a', player })
    expect(s.tabs[1].player).toEqual(player)
    expect(tabsReducer(s, { type: 'reset' })).toEqual(initialTabs())
  })
})
