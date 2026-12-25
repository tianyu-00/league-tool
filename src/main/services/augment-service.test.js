import { describe, expect, it, vi } from 'vitest'
import { makeScreen } from '../vision/test-frames.js'
import { createAugmentService } from './augment-service.js'

const AUGMENTS = [
  { id: 1001, name: '拯救' },
  { id: 1002, name: '弹球' },
  { id: 1003, name: '高压锅' },
  { id: 1004, name: '坚韧' },
  { id: 5, nameId: 'OldArena', name: '竞技场的旧强化' }, // below 1000: Arena's, not Mayhem's
  { id: 1300, nameId: 'ThingOnlyArenaHas', name: '竞技场新强化' }, // from 1000, but Arena's
]
// The Mayhem ones carry the client's `ARAM_` prefix in their internal name.
for (const a of AUGMENTS) a.nameId ??= `ARAM_${a.id}`
const frame = (options) => ({ bitmap: makeScreen(options), cropPng: () => Buffer.alloc(0) })

function setup({
  measure = () => NaN, // the synthetic screens have no real text to measure
  on = true,
  phase = 'InProgress',
  queueId = 2400,
  locale = 'zh_CN',
  screen = () => frame({ cards: 3, seed: 1 }),
  paused = () => false,
  intervalMs = 1e9, // the test takes the pictures itself
  fastIntervalMs = 1e9,
  texts = [['拯救', '弹球', '高压锅']],
} = {}) {
  let current = { phase }
  let enabled = on
  const clientListeners = []
  const settingsListeners = []
  const queue = [...texts]
  const lcu = {
    get: vi.fn(async (uri) =>
      uri === '/lol-gameflow/v1/session'
        ? { gameData: { queue: { id: queueId } } }
        : { locale, region: 'EUW' },
    ),
  }
  const capture = vi.fn(async () => screen())
  const reader = {
    prepare: vi.fn(async () => {}),
    read: vi.fn(async () => (queue.length > 1 ? queue.shift() : queue[0])),
    close: vi.fn(async () => {}),
  }
  const service = createAugmentService({
    lcu,
    clientState: {
      get: () => current,
      onChange: (fn) => (clientListeners.push(fn), () => {}),
    },
    gameData: {
      augments: async () => AUGMENTS,
      augmentRarities: async () => ({ 1001: 'gold', 1002: 'silver', 1003: 'prismatic' }),
      // 446656 and 6656 are the same item; only the prismatic copy (from 440000) is offered
      names: async () => ({ 6656: '永霜', 446656: '永霜', 443083: '狂徒铠甲' }),
    },
    settings: {
      get: () => ({ augmentRecognition: enabled }),
      onChange: (fn) => (settingsListeners.push(fn), () => {}),
    },
    capture,
    paused,
    reader,
    measureName: () => measure(),
    intervalMs,
    fastIntervalMs,
    log: vi.fn(),
  })
  return {
    service,
    lcu,
    capture,
    reader,
    setPhase(next) {
      current = { phase: next }
      for (const listener of clientListeners) listener(current)
    },
    setting(next) {
      enabled = next
      for (const listener of settingsListeners) listener({})
    },
    status: (wanted) => vi.waitFor(() => expect(service.get().status).toBe(wanted)),
  }
}

describe('when it watches', () => {
  it('does nothing unless the player turned it on', async () => {
    const t = setup({ on: false })
    await t.status('off')
    await t.service.tick()
    expect(t.lcu.get).not.toHaveBeenCalled()
    expect(t.capture).not.toHaveBeenCalled()
  })

  it('waits outside a game and in a game that is not ARAM: Mayhem, taking no pictures', async () => {
    const lobby = setup({ phase: 'Lobby' })
    await lobby.status('waiting')
    expect(lobby.lcu.get).not.toHaveBeenCalled()

    const other = setup({ queueId: 420 }) // ranked solo
    await vi.waitFor(() => expect(other.lcu.get).toHaveBeenCalled())
    await other.status('waiting')
    await other.service.tick()
    expect(other.capture).not.toHaveBeenCalled()
    expect(other.reader.prepare).not.toHaveBeenCalled()
  })

  it('watches a Mayhem game, with the text recogniser set up for the client language', async () => {
    const t = setup()
    await t.status('watching')
    expect(t.reader.prepare).toHaveBeenCalledWith('chi_sim', [
      '拯救',
      '弹球',
      '高压锅',
      '坚韧',
      '竞技场新强化',
    ])
  })

  it('watches an Arena game too, reading every augment name (Arena offers some of Mayhem’s)', async () => {
    const t = setup({ queueId: 1700 })
    await t.status('watching')
    expect(t.service.get().game).toBe('arena')
    const [, withItems] = t.reader.prepare.mock.calls[0]
    expect(withItems).toEqual(expect.arrayContaining(['永霜', '狂徒铠甲']))
    expect(withItems.filter((n) => n === '永霜')).toHaveLength(1)
    const [, names] = t.reader.prepare.mock.calls[0]
    expect(names).toEqual(expect.arrayContaining(['竞技场的旧强化', '竞技场新强化']))
    expect(names.length).toBe(AUGMENTS.filter((x) => x.name).length + 2)
    // Arena 3x6, as the live client reports it
    const sixTeams = setup({ queueId: 1750 })
    await sixTeams.status('watching')
    expect(sixTeams.service.get().game).toBe('arena')
    const mayhem = setup()
    await mayhem.status('watching')
    expect(mayhem.service.get().game).toBe('mayhem')
  })

  it('says so when the client language is not supported, and takes no pictures', async () => {
    const t = setup({ locale: 'de_DE' })
    await t.status('unavailable')
    expect(t.service.get().reason).toMatch(/de_DE/)
    await t.service.tick()
    expect(t.capture).not.toHaveBeenCalled()
  })

  it('stops, and lets go of the recogniser, when the game ends or the setting is turned off', async () => {
    const t = setup()
    await t.status('watching')
    t.setPhase('EndOfGame')
    await t.status('waiting')
    expect(t.reader.close).toHaveBeenCalled()

    t.setPhase('InProgress')
    await t.status('watching')
    t.setting(false)
    await t.status('off')
    expect(t.service.get().offer).toBeNull()
  })
})

describe('reading the offer', () => {
  it('reads the cards from the first picture that shows them all, with their rarity', async () => {
    const t = setup()
    await t.status('watching')
    await t.service.tick()
    expect(t.service.get().offer).toEqual([
      { augmentId: 1001, name: '拯救', rarity: 'gold' },
      { augmentId: 1002, name: '弹球', rarity: 'silver' },
      { augmentId: 1003, name: '高压锅', rarity: 'prismatic' },
    ])
    expect(t.service.get().seq).toBe(1)
  })

  it('does not read the same cards again, but reads a reroll', async () => {
    let seed = 1
    const t = setup({
      screen: () => frame({ cards: 3, seed }),
      texts: [
        ['拯救', '弹球', '高压锅'],
        ['拯救', '弹球', '拯救'], // a reroll changed the third card
      ],
    })
    await t.status('watching')
    for (let i = 0; i < 4; i++) await t.service.tick()
    expect(t.reader.read).toHaveBeenCalledTimes(1)

    seed = 2
    await t.service.tick()
    await t.service.tick()
    expect(t.reader.read).toHaveBeenCalledTimes(2)
    expect(t.service.get().seq).toBe(2)
  })

  it('shows a card it cannot tell as unknown rather than guessing', async () => {
    const t = setup({ texts: [['拯救', '弹球', '甘拓大师'], ['甘拓大师']] })
    await t.status('watching')
    await t.service.tick()
    await t.service.tick()
    expect(t.service.get().offer?.[2]).toEqual({ augmentId: null, name: null, rarity: null })
  })

  it('reads an unknown card again at once, larger, on the same picture', async () => {
    const t = setup({
      texts: [
        ['拯救', '弹球', '甘拓大师'], // the third does not read at the normal size
        ['高压锅'], // only that card is read again, larger
      ],
    })
    await t.status('watching')
    for (let i = 0; i < 5; i++) await t.service.tick()
    expect(t.reader.read).toHaveBeenCalledTimes(2)
    expect(t.reader.read.mock.calls.map((call) => [call[1].length, call[2]])).toEqual([
      [3, 1],
      [1, 2],
    ])
    expect(t.service.get().offer?.[2]?.augmentId).toBe(1003)
    expect(t.service.get().seq).toBe(1) // the offer is shown once, complete
  })

  it('keeps reading an unknown card on later pictures, a few times at most', async () => {
    const stuck = setup({ texts: [['拯救', '弹球', '甘拓大师'], ['甘拓大师']] })
    await stuck.status('watching')
    for (let i = 0; i < 8; i++) await stuck.service.tick()
    // Three pictures, each read at two sizes; after the first only the unknown card is read.
    expect(stuck.reader.read).toHaveBeenCalledTimes(6)
    expect(stuck.reader.read.mock.calls.map((call) => call[1].length)).toEqual([3, 1, 1, 1, 1, 1])
    expect(stuck.service.get().offer?.[2]?.augmentId).toBeNull()
    expect(stuck.service.get().seq).toBe(1) // reading it again did not change the answer
  })

  it('refuses a name that is not as wide as the text on the card', async () => {
    // 邦！ (one character and a mark) was read as 坚韧: the text is far too narrow for two characters.
    const widths = [53, 53, 33]
    const t = setup({
      measure: () => widths.shift() ?? 33,
      texts: [['拯救', '弹球', '坚韧'], ['坚韧']],
    })
    await t.status('watching')
    await t.service.tick()
    expect(t.service.get().offer?.map((card) => card.name)).toEqual(['拯救', '弹球', null])
  })

  it('accepts the same name when the text is as wide as it should be', async () => {
    const t = setup({ measure: () => 53, texts: [['拯救', '弹球', '坚韧']] })
    await t.status('watching')
    await t.service.tick()
    expect(t.service.get().offer?.map((card) => card.name)).toEqual(['拯救', '弹球', '坚韧'])
  })

  it('shows nothing when no card is an augment, as with the scoreboard (Tab) that looks like cards', async () => {
    const t = setup({ texts: [['', '甘拓大师', '那么']] })
    await t.status('watching')
    for (let i = 0; i < 8; i++) await t.service.tick()
    expect(t.service.get().offer).toBeNull()
    expect(t.service.get().seq).toBe(0)
    // It is read a few times (at two sizes each) in case the cards were still moving, then left alone.
    expect(t.reader.read).toHaveBeenCalledTimes(6)
  })

  it('shows the offer once the names can be read, if the first readings found nothing', async () => {
    const t = setup({
      texts: [
        ['', '', ''],
        ['', '', ''],
        ['拯救', '弹球', '高压锅'],
      ],
    })
    await t.status('watching')
    await t.service.tick()
    expect(t.service.get().offer).toBeNull()
    await t.service.tick()
    expect(t.service.get().offer?.map((card) => card.augmentId)).toEqual([1001, 1002, 1003])
  })

  it('fills in only the unknown card, and keeps the cards it already told', async () => {
    const t = setup({
      texts: [
        ['拯救', '弹球', '甘拓大师'], // the third card is unknown
        ['甘拓大师'], // still unknown larger
        ['高压锅'], // a later picture: right now
      ],
    })
    await t.status('watching')
    for (let i = 0; i < 4; i++) await t.service.tick()
    expect(t.reader.read.mock.calls.map((call) => call[1].length)).toEqual([3, 1, 1])
    expect(t.service.get().offer?.map((card) => card.augmentId)).toEqual([1001, 1002, 1003])
  })

  it('does not blink when a reroll flips the cards: a blank picture, or one or two cards, change nothing', async () => {
    let cards = 3
    const t = setup({ screen: () => frame({ cards, seed: 1 }) })
    await t.status('watching')
    await t.service.tick()
    const offer = t.service.get().offer
    expect(offer).not.toBeNull()
    for (const [n, text] of [
      [0, 'blank'],
      [2, 'two cards'],
      [1, 'one card'],
    ]) {
      cards = n
      await t.service.tick()
      expect(t.service.get().offer, text).toBe(offer)
    }
    cards = 3
    await t.service.tick() // back: still the same cards, nothing to read again
    expect(t.service.get().seq).toBe(1)
    expect(t.reader.read).toHaveBeenCalledTimes(1)
  })

  it('shows no offer for one or two cards that appear on their own', async () => {
    const t = setup({ screen: () => frame({ cards: 1, seed: 1 }) })
    await t.status('watching')
    for (let i = 0; i < 3; i++) await t.service.tick()
    expect(t.service.get().offer).toBeNull()
    expect(t.reader.read).not.toHaveBeenCalled()
  })

  it('clears the offer when the cards are gone, and reads the next offer as new', async () => {
    let cards = 3
    const t = setup({ screen: () => frame({ cards, seed: 1 }) })
    await t.status('watching')
    await t.service.tick()
    expect(t.service.get().offer).not.toBeNull()

    cards = 0
    await t.service.tick() // the cards flip when rerolled: one empty picture is not "gone"
    expect(t.service.get().offer).not.toBeNull()
    await t.service.tick()
    expect(t.service.get().offer).toBeNull()

    cards = 3
    await t.service.tick()
    expect(t.service.get().seq).toBe(2)
  })

  it('checks with a small picture while no cards are shown, and takes a full one now and then', async () => {
    const t = setup({ screen: () => frame({ cards: 0 }) })
    await t.status('watching')
    for (let i = 0; i < 20; i++) await t.service.tick()
    const calls = t.capture.mock.calls.map(([options]) => (options?.probe ? 'small' : 'full'))
    expect(calls).toEqual([...Array(19).fill('small'), 'full'])
  })

  it('takes the full picture as soon as the small one shows the cards', async () => {
    const t = setup()
    await t.status('watching')
    await t.service.tick()
    expect(t.capture.mock.calls.map(([options]) => (options?.probe ? 'small' : 'full'))).toEqual([
      'small',
      'full',
    ])
    expect(t.service.get().offer).toHaveLength(3)
  })

  it('takes no pictures while it is paused, and carries on after', async () => {
    let moving = true
    const t = setup({ paused: () => moving })
    await t.status('watching')
    await t.service.tick()
    expect(t.capture).not.toHaveBeenCalled()
    moving = false
    await t.service.tick()
    expect(t.capture).toHaveBeenCalled()
  })

  it('looks again sooner while cards are on screen than while there are none', async () => {
    const cards = setup({ intervalMs: 300, fastIntervalMs: 10 })
    const none = setup({ screen: () => frame({ cards: 0 }), intervalMs: 300, fastIntervalMs: 10 })
    await cards.status('watching')
    await none.status('watching')
    await new Promise((r) => setTimeout(r, 500))
    cards.service.stop()
    none.service.stop()
    expect(cards.capture.mock.calls.length).toBeGreaterThan(none.capture.mock.calls.length * 2)
  })

  it('reports a window it cannot capture, and carries on when it can again', async () => {
    let visible = false
    const t = setup({ screen: () => (visible ? frame({ cards: 3 }) : null) })
    await t.status('watching')
    await t.service.tick()
    expect(t.service.get()).toMatchObject({ status: 'unavailable' })
    visible = true
    await t.service.tick()
    expect(t.service.get()).toMatchObject({ status: 'watching', reason: null })
  })

  it('drops a picture that finishes after the game ended', async () => {
    let finish
    const t = setup({ screen: () => new Promise((resolve) => (finish = resolve)) })
    await t.status('watching')
    const slow = t.service.tick()
    t.setPhase('EndOfGame')
    await t.status('waiting')
    finish(frame({ cards: 3 }))
    await slow
    expect(t.service.get().offer).toBeNull()
  })
})
