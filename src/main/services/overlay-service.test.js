import { describe, expect, it, vi } from 'vitest'
import { buildOverlay, createOverlayService, MAX_COMBO_ROWS } from './overlay-service.js'

const NAMES = { 1: '弹球', 2: '高压锅', 3: '循环往复', 4: '王冠之重', 5: '极冰寒狱', 6: '拯救' }
const card = (augmentId) => ({ augmentId, name: NAMES[augmentId] ?? null, rarity: 'gold' })
const stat = (id, tier, score, pickRate) => ({ id, tier, score, pickRate })
const STATS = [stat(1, 0, 91, 0.098), stat(2, 1, 74, 0.062), stat(6, 3, 52, 0.041)]
const base = { championName: '时光守护者', names: NAMES, stats: STATS }

describe('buildOverlay', () => {
  it('gives each card its stats for the champion, and marks the cards that are in a combo', () => {
    const state = buildOverlay({
      ...base,
      offer: [card(6), card(1), card(2)],
      combos: [{ augmentIds: [1, 2], tags: ['strong'] }],
    })
    expect(state).toMatchObject({ visible: true, championName: '时光守护者' })
    if (!state.visible) throw new Error('expected a visible overlay')
    expect(state.cards.map((c) => [c.name, c.tier, c.pickRate, c.score, c.inCombo])).toEqual([
      ['拯救', 3, 0.041, 52, false],
      ['弹球', 0, 0.098, 91, true],
      ['高压锅', 1, 0.062, 74, true],
    ])
  })

  it('falls back to the overall pick rate for an augment the champion has no stats for', () => {
    const state = buildOverlay({
      ...base,
      offer: [card(1), card(4), card(5)],
      overall: [
        { id: 4, pickRate: 0.31, tier: 2, label: 'A+' },
        { id: 1, pickRate: 0.5 }, // the champion's own stats win
      ],
      combos: [],
    })
    if (!state.visible) throw new Error('expected a visible overlay')
    expect(
      state.cards.map((c) => [c.name, c.pickRate, c.overall ?? false, c.tier, c.tierLabel]),
    ).toEqual([
      ['弹球', 0.098, false, 0, null],
      ['王冠之重', 0.31, true, 2, 'A+'],
      ['极冰寒狱', null, false, null, null], // not in the overall list either
    ])
  })

  it('lists only the combos that include an offered augment, best first, with those marked', () => {
    const state = buildOverlay({
      ...base,
      offer: [card(1), card(6)],
      combos: [
        { augmentIds: [1, 5], tags: ['trap'] },
        { augmentIds: [3, 4], tags: ['god'] }, // nothing on offer: not shown
        { augmentIds: [1, 2], tags: ['entertainment'], note: '  Fun, not strong.  ' },
        { augmentIds: [6, 4, 3], tags: ['god'] },
      ],
    })
    if (!state.visible) throw new Error('expected a visible overlay')
    // The site's comment comes along (trimmed); a combo without one has none.
    expect(state.combos.map((c) => c.note)).toEqual([null, 'Fun, not strong.', null])
    expect(
      state.combos.map((c) => [c.tag, c.parts.map((p) => `${p.name}${p.offered ? '*' : ''}`)]),
    ).toEqual([
      ['god', ['拯救*', '王冠之重', '循环往复']],
      ['entertainment', ['弹球*', '高压锅']],
      ['trap', ['弹球*', '极冰寒狱']],
    ])
  })

  it('shows at most a few combos, counts the rest and says when a hidden one is a trap', () => {
    const many = (tags, n) => Array.from({ length: n }, () => ({ augmentIds: [1, 2], tags }))
    const calm = buildOverlay({
      ...base,
      offer: [card(1)],
      combos: many(['strong'], MAX_COMBO_ROWS + 2),
    })
    if (!calm.visible) throw new Error('expected a visible overlay')
    expect(calm.combos).toHaveLength(MAX_COMBO_ROWS)
    expect(calm).toMatchObject({ hiddenCombos: 2, hiddenTrap: false })

    // The trap ranks last, so it is the one cut off.
    const trap = buildOverlay({
      ...base,
      offer: [card(1)],
      combos: [...many(['strong'], MAX_COMBO_ROWS), { augmentIds: [1, 5], tags: ['trap'] }],
    })
    expect(trap).toMatchObject({ hiddenCombos: 1, hiddenTrap: true })
  })

  it('shows a card it could not read as such, and copes with missing data', () => {
    const state = buildOverlay({
      ...base,
      stats: null,
      combos: null,
      offer: [card(1), { augmentId: null, name: null, rarity: null }],
    })
    if (!state.visible) throw new Error('expected a visible overlay')
    expect(state.cards[0]).toMatchObject({
      name: '弹球',
      tier: null,
      pickRate: null,
      inCombo: false,
    })
    expect(state.cards[1]).toMatchObject({ augmentId: null, name: null })
    expect(state.combos).toEqual([])
  })
})

describe('the overlay service', () => {
  function setup({ championId = 26, status = 'watching', findOwnChampion = undefined } = {}) {
    let aug = { status, game: 'mayhem', offer: null }
    let cs = { active: true, mayhem: true, arena: false, championId }
    const augListeners = []
    const csListeners = []
    const mayhem = {
      getMayhemChampion: vi.fn(async () => ({
        ok: true,
        augments: STATS,
        combos: [{ augmentIds: [1, 2], tags: ['strong'] }],
      })),
    }
    const service = createOverlayService({
      augments: { get: () => aug, onChange: (fn) => (augListeners.push(fn), () => {}) },
      champSelect: { get: () => cs, onChange: (fn) => (csListeners.push(fn), () => {}) },
      mayhem,
      gameData: {
        names: async (kind) => (kind === 'champion' ? { 26: '时光守护者', 89: '蕾欧娜' } : NAMES),
      },
      findOwnChampion,
      log: vi.fn(),
    })
    return {
      service,
      mayhem,
      setGame(game) {
        aug = { ...aug, game }
      },
      offer(next, nextStatus = aug.status) {
        aug = { ...aug, status: nextStatus, offer: next }
        for (const fn of augListeners) fn(aug)
      },
      champion(next) {
        cs = { ...cs, ...next }
        for (const fn of csListeners) fn(cs)
      },
      shown: () => vi.waitFor(() => expect(service.get().visible).toBe(true)),
    }
  }

  it('in Arena, shows each augment’s pick rate from the Arena data and no combos', async () => {
    const t = setup()
    t.mayhem.getArenaChampion = vi.fn(async () => ({
      ok: true,
      augments: [{ id: 1, pickRate: 0.11, rarity: 'silver', games: 5 }],
      build: { lastItems: [{ ids: [447121], pickRate: 0.3, winRate: 0.5, avgPlace: 3.4 }] },
    }))
    t.mayhem.getMayhemChampion.mockClear() // the warm-up before the game was known
    t.setGame('arena')
    // the third card is a prismatic item: the client has a copy of it per name (6656 and 447121)
    t.offer([card(1), card(2), { ...card(447121), name: '暮色之锋', itemIds: [447121] }])
    await t.shown()
    expect(t.mayhem.getArenaChampion).toHaveBeenCalledWith(26)
    expect(t.mayhem.getMayhemChampion).not.toHaveBeenCalled()
    const state = t.service.get()
    expect(state).toMatchObject({ game: 'arena', source: 'opgg', combos: [] })
    expect(state.cards[0]).toMatchObject({ pickRate: 0.11, tier: null, score: null })
    // Not among the champion's most picked: no stats, not a made-up number.
    expect(state.cards[1]).toMatchObject({ pickRate: null })
    // a prismatic item: its pick rate among the champion's prismatic items
    expect(state.cards[2]).toMatchObject({ pickRate: 0.3, item: true, winRate: 0.5, avgPlace: 3.4 })
  })

  it('loads the champion’s data as soon as the champion is known, before any offer', async () => {
    const t = setup({ championId: null })
    expect(t.mayhem.getMayhemChampion).not.toHaveBeenCalled()
    t.champion({ championId: 26 })
    expect(t.mayhem.getMayhemChampion).toHaveBeenCalledWith(26)
    t.champion({ championId: 26 }) // another update, same champion: nothing more to load
    expect(t.mayhem.getMayhemChampion).toHaveBeenCalledTimes(1)
    t.champion({ championId: 89 }) // a swap
    expect(t.mayhem.getMayhemChampion).toHaveBeenCalledTimes(2)
  })

  it('shows the offer for the player’s champion, and hides it when the cards go away', async () => {
    const t = setup()
    expect(t.service.get()).toEqual({ visible: false })
    t.offer([card(1), card(2)])
    await t.shown()
    expect(t.mayhem.getMayhemChampion).toHaveBeenCalledWith(26)
    expect(t.service.get()).toMatchObject({ championName: '时光守护者' })
    t.offer(null)
    await vi.waitFor(() => expect(t.service.get().visible).toBe(false))
  })

  it('shows nothing outside a watched game, or without a champion', async () => {
    const waiting = setup({ status: 'waiting' })
    waiting.offer([card(1)])
    await new Promise((r) => setTimeout(r, 10))
    expect(waiting.service.get().visible).toBe(false)

    const unknown = setup({ championId: null })
    unknown.offer([card(1)])
    await new Promise((r) => setTimeout(r, 10))
    expect(unknown.service.get().visible).toBe(false)
  })

  it('asks the game for the champion when the app started after champion select', async () => {
    const t = setup({ championId: null, findOwnChampion: vi.fn(async () => 89) })
    t.offer([card(1)])
    await t.shown()
    expect(t.mayhem.getMayhemChampion).toHaveBeenLastCalledWith(89)
  })

  it('keeps the champion from champion select after it ends, and follows a swap', async () => {
    const t = setup({ championId: 26 })
    t.champion({ active: false, mayhem: false, championId: null }) // the game started
    t.offer([card(1)])
    await t.shown()
    expect(t.mayhem.getMayhemChampion).toHaveBeenLastCalledWith(26)
  })

  it('drops an answer that arrives after the cards went away', async () => {
    const t = setup()
    let finish
    t.mayhem.getMayhemChampion.mockImplementationOnce(() => new Promise((r) => (finish = r)))
    t.offer([card(1)])
    t.offer(null)
    finish({ ok: true, augments: STATS, combos: [] })
    await new Promise((r) => setTimeout(r, 10))
    expect(t.service.get().visible).toBe(false)
  })
})
