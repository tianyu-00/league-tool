import { describe, expect, it, vi } from 'vitest'
import { createRuneService, PAGE_PREFIX, pickPage } from './rune-service.js'

const page = (id, name, over = {}) => ({ id, name, isEditable: true, order: id, ...over })
const RUNES = {
  primaryStyleId: 8000,
  subStyleId: 8300,
  perkIds: [8008, 8009, 9104, 8017, 8345, 8410, 5005, 5008, 5011],
  games: 100,
  pickRate: 0.5,
  winRate: 0.5,
}
const TARGET = { opgg: 'ranked', position: 'adc' }

describe('pickPage', () => {
  const mine = [page(1, 'Ranked'), page(2, 'Aram'), page(3, 'Other')]

  it('takes the app’s own page from before, whatever else there is', () => {
    const pages = [...mine, page(4, `${PAGE_PREFIX}Ashe`)]
    expect(pickPage(pages, { canAddCustomPage: true })).toEqual({ kind: 'update', id: 4 })
    expect(pickPage(pages, { canAddCustomPage: false })).toEqual({ kind: 'update', id: 4 })
  })

  it('else a new page, when the client has room', () => {
    expect(pickPage(mine, { canAddCustomPage: true })).toEqual({ kind: 'create' })
  })

  it('else the last page in the list: the player allows any page to be used', () => {
    expect(pickPage(mine, { canAddCustomPage: false })).toEqual({ kind: 'update', id: 3 })
    expect(pickPage(mine, null)).toEqual({ kind: 'update', id: 3 })
    // by the order the client gives them, not their position in the list
    const unordered = [
      page(1, 'A', { order: 3 }),
      page(2, 'B', { order: 1 }),
      page(3, 'C', { order: 2 }),
    ]
    expect(pickPage(unordered, null)).toEqual({ kind: 'update', id: 1 })
  })

  it('leaves a page that cannot be edited, and has nothing to write to when none can', () => {
    const pages = [page(1, 'Free'), page(2, 'Locked', { isEditable: false })]
    expect(pickPage(pages, null)).toEqual({ kind: 'update', id: 1 })
    expect(pickPage([page(2, 'Locked', { isEditable: false })], null)).toEqual({ kind: 'none' })
    expect(pickPage([page(5, `${PAGE_PREFIX}X`, { isEditable: false })], null)).toEqual({
      kind: 'none',
    })
    expect(pickPage([], null)).toEqual({ kind: 'none' })
  })
})

function setup({
  pages = [page(1, 'Ranked'), page(2, 'Aram')],
  canAdd = false,
  runes = [RUNES],
  chatNote = false,
} = {}) {
  const lcu = {
    get: vi.fn(async (uri) =>
      uri.endsWith('/inventory')
        ? { canAddCustomPage: canAdd }
        : uri === '/lol-chat/v1/conversations'
          ? [{ id: 'abc@champ-select.eu1.pvp.net', type: 'championSelect' }]
          : pages,
    ),
    put: vi.fn(async () => ({})),
    post: vi.fn(async () => ({})),
  }
  const stats = { opgg: { getBuild: vi.fn(async () => ({ runePages: runes })) } }
  const service = createRuneService({
    lcu,
    stats,
    gameData: { names: async () => ({ 22: 'Ashe', 99: 'A very long champion name here' }) },
    settings: { get: () => ({ mayhemChatNote: chatNote }) },
  })
  return { service, lcu, stats }
}

describe('importRunes', () => {
  it('writes the most played page into the app’s own page, and makes it the current one', async () => {
    const t = setup({ pages: [page(1, 'Ranked'), page(2, `${PAGE_PREFIX}Zed`)] })
    expect(await t.service.importRunes(22, TARGET)).toEqual({
      ok: true,
      title: `${PAGE_PREFIX}Ashe`,
      page: 2,
    })
    expect(t.stats.opgg.getBuild).toHaveBeenCalledWith(22, { mode: 'ranked', position: 'adc' })
    expect(t.lcu.put).toHaveBeenCalledTimes(1)
    const [uri, body] = t.lcu.put.mock.calls[0]
    expect(uri).toBe('/lol-perks/v1/pages/2')
    expect(body).toEqual({
      name: `${PAGE_PREFIX}Ashe`,
      primaryStyleId: 8000,
      subStyleId: 8300,
      selectedPerkIds: RUNES.perkIds,
      current: true,
    })
    expect(t.lcu.post).not.toHaveBeenCalled()
  })

  it('creates a page when there is room and no page of the app’s yet', async () => {
    const t = setup({ canAdd: true })
    expect(await t.service.importRunes(22, TARGET)).toMatchObject({ ok: true, page: null })
    expect(t.lcu.post).toHaveBeenCalledWith(
      '/lol-perks/v1/pages',
      expect.objectContaining({ current: true }),
    )
    expect(t.lcu.put).not.toHaveBeenCalled()
  })

  it('takes the last page when there is no room, and that page is the app’s from then on', async () => {
    const t = setup({ canAdd: false })
    expect(await t.service.importRunes(22, TARGET)).toMatchObject({ ok: true, page: 2 })
    expect(t.lcu.put.mock.calls[0][0]).toBe('/lol-perks/v1/pages/2')
    expect(t.lcu.post).not.toHaveBeenCalled()
    // the next time it is found by its name, and the first page is left alone
    const again = setup({ pages: [page(1, 'Ranked'), page(2, `${PAGE_PREFIX}Ashe`)] })
    await again.service.importRunes(22, TARGET)
    expect(again.lcu.put.mock.calls[0][0]).toBe('/lol-perks/v1/pages/2')
  })

  it('cuts a long name to what the client takes, and refuses what it cannot do', async () => {
    const long = setup()
    const done = await long.service.importRunes(99, TARGET)
    expect(done.title.length).toBeLessThanOrEqual(25)
    const none = setup({ runes: [] })
    expect(await none.service.importRunes(22, TARGET)).toMatchObject({
      ok: false,
      error: { code: 'UNAVAILABLE' },
    })
    expect(none.lcu.put).not.toHaveBeenCalled()
    expect(await none.service.importRunes(0, TARGET)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' },
    })
    const locked = setup({ pages: [page(1, 'Locked', { isEditable: false })] })
    expect(await locked.service.importRunes(22, TARGET)).toMatchObject({
      ok: false,
      error: { code: 'NO_PAGE' },
    })
  })

  it('writes nothing when the pages cannot be read, or the data cannot be loaded', async () => {
    const unreadable = setup()
    unreadable.lcu.get.mockImplementation(async (uri) =>
      uri.endsWith('/inventory') ? {} : { not: 'a list' },
    )
    expect(await unreadable.service.importRunes(22, TARGET)).toMatchObject({ ok: false })
    expect(unreadable.lcu.put).not.toHaveBeenCalled()
    const down = setup()
    down.stats.opgg.getBuild.mockRejectedValue(new Error('down'))
    expect(await down.service.importRunes(22, TARGET)).toMatchObject({
      ok: false,
      error: { code: 'UNAVAILABLE' },
    })
  })

  it('does one import at a time', async () => {
    const t = setup()
    const order = []
    t.lcu.put.mockImplementation(async () => {
      order.push('start')
      await new Promise((r) => setTimeout(r, 5))
      order.push('end')
    })
    await Promise.all([t.service.importRunes(22, TARGET), t.service.importRunes(99, TARGET)])
    expect(order).toEqual(['start', 'end', 'start', 'end'])
  })
})

describe('the chat note', () => {
  it('says the runes were set when asked to, and not when the caller sends one line itself', async () => {
    const t = setup({ chatNote: true })
    await t.service.importRunes(22, TARGET)
    expect(t.lcu.post).toHaveBeenCalledTimes(1)
    expect(t.lcu.post.mock.calls[0][1]).toEqual({
      body: '[League Tool] Ashe - Runes ✔',
      type: 'celebration',
    })
    const quiet = setup({ chatNote: true })
    await quiet.service.importRunes(22, TARGET, { announce: false })
    expect(quiet.lcu.post).not.toHaveBeenCalled()
    const off = setup()
    await off.service.importRunes(22, TARGET)
    expect(off.lcu.post).not.toHaveBeenCalled()
  })
})

describe('importRunesFor', () => {
  const second = { ...RUNES, perkIds: [1, 2, 3, 4, 5, 6, 7, 8, 9], primaryStyleId: 8100 }

  it('sets the page the player picked, for the mode and role they are looking at', async () => {
    const t = setup({ chosen: undefined, runes: [RUNES, second] })
    expect(
      await t.service.importRunesFor(22, { mode: 'rift', position: 'adc', index: 1 }),
    ).toMatchObject({ ok: true })
    expect(t.stats.opgg.getBuild).toHaveBeenCalledWith(22, { mode: 'ranked', position: 'adc' })
    expect(t.lcu.put.mock.calls[0][1]).toMatchObject({
      primaryStyleId: 8100,
      selectedPerkIds: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    })
  })

  it.each([
    ['Summoner’s Rift without a role', { mode: 'rift' }],
    ['Mayhem', { mode: 'mayhem' }],
    ['a page that is not a number', { mode: 'aram', index: '1' }],
    ['a negative page', { mode: 'aram', index: -1 }],
    ['nothing', undefined],
  ])('refuses %s', async (_, request) => {
    const t = setup()
    expect(await t.service.importRunesFor(22, request)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' },
    })
    expect(t.lcu.put).not.toHaveBeenCalled()
  })

  it('says so when that page is not in the data', async () => {
    const t = setup({ runes: [RUNES] })
    expect(await t.service.importRunesFor(22, { mode: 'aram', index: 3 })).toMatchObject({
      ok: false,
      error: { code: 'UNAVAILABLE' },
    })
  })
})
