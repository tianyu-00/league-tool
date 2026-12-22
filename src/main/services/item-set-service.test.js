import { describe, expect, it, vi } from 'vitest'
import {
  buildItemSet,
  createItemSetService,
  replaceOwnSet,
  SET_PREFIX,
} from './item-set-service.js'

const option = (ids) => ({ ids, games: 10, pickRate: 0.5, winRate: 0.5 })
const BUILD = {
  starterItems: [option([1055]), option([1056])],
  coreItems: [option([3157, 3020, 3102])],
  boots: [option([3020])],
  lastItems: [1, 2, 3, 4, 5, 6, 7].map((n) => option([4000 + n])),
}
const theirs = (title) => ({ uid: title, title, blocks: [], associatedChampions: [] })

describe('buildItemSet', () => {
  const CORE = [
    option([1, 2, 3]),
    option([1, 3, 2]), // same items, another order
    option([3, 2, 1]),
    option([1, 2, 4]),
    option([5, 6, 7]),
    option([8, 9, 10]),
  ]
  const build = {
    ...BUILD,
    coreItems: CORE,
    boots: [option([3020]), option([3009]), option([3020])],
  }
  const types = (set) => set.blocks.map((b) => b.type)

  it('has blocks for the top options, every boot and every last item, for Howling Abyss', () => {
    const set = buildItemSet(build, { championId: 26, championName: 'Zilean' })
    expect(set.title).toBe(`${SET_PREFIX}Zilean`)
    expect(set.associatedChampions).toEqual([26])
    expect(set.associatedMaps).toEqual([12])
    expect(types(set)).toEqual([
      'Starting items 1 · 50%',
      'Starting items 2 · 50%',
      'Core items 1 · 50%',
      'Core items 2 · 50%',
      'Core items 3 · 50%',
      'Boots',
      'Last items',
    ])
    expect(set.blocks[2].items.map((i) => i.id)).toEqual(['1', '2', '3'])
    // Boots: each once, in pick order. Last items: all seven.
    expect(set.blocks[5].items.map((i) => i.id)).toEqual(['3020', '3009'])
    expect(set.blocks[6].items).toHaveLength(7)
  })

  it('skips the same items in another order when diversifying, and keeps them when not', () => {
    const idsOf = (set) =>
      set.blocks
        .filter((b) => b.type.startsWith('Core'))
        .map((b) => b.items.map((i) => i.id).join())
    const on = buildItemSet(build, { championId: 1, championName: 'A', diversify: true })
    expect(idsOf(on)).toEqual(['1,2,3', '1,2,4', '5,6,7'])
    const off = buildItemSet(build, { championId: 1, championName: 'A', diversify: false })
    expect(idsOf(off)).toEqual(['1,2,3', '1,3,2', '3,2,1'])
  })

  it('leaves out a group without data', () => {
    const set = buildItemSet({ ...BUILD, boots: [] }, { championId: 1, championName: 'Annie' })
    expect(types(set)).not.toContain('Boots')
  })
})

describe('replaceOwnSet', () => {
  it('keeps every set of the player and drops only this app’s earlier one', () => {
    const next = { uid: 'new', title: `${SET_PREFIX}Zilean` }
    const result = replaceOwnSet(
      [theirs('Aram - Thresh'), theirs(`${SET_PREFIX}Annie`), theirs('Aram - Blitz')],
      next,
    )
    expect(result.map((s) => s.title)).toEqual(['Aram - Thresh', 'Aram - Blitz', next.title])
  })
})

describe('importItemSet', () => {
  function setup({
    sets = [theirs('Aram - Thresh')],
    summoner = { summonerId: 99 },
    chatNote = false,
    source = 'opgg',
    rooms = [
      { id: 'club@x.pvp.net', type: 'club' },
      { id: 'abc123@champ-select.eu1.pvp.net', type: 'championSelect' },
    ],
  } = {}) {
    const lcu = {
      get: vi.fn(async (uri) =>
        uri.includes('current-summoner')
          ? summoner
          : uri === '/lol-chat/v1/conversations'
            ? rooms
            : { accountId: 1, itemSets: sets },
      ),
      put: vi.fn(async () => ({})),
      post: vi.fn(async () => ({})),
    }
    const stats = { opgg: { getBuild: vi.fn(async () => BUILD) } }
    const gameData = { names: vi.fn(async () => ({ 26: 'Zilean' })) }
    const mayhemBuild = vi.fn(async () => BUILD)
    return {
      lcu,
      stats,
      mayhemBuild,
      service: createItemSetService({
        lcu,
        gameData,
        stats,
        mayhemBuild,
        settings: {
          get: () => ({
            itemSetDiversify: true,
            mayhemChatNote: chatNote,
            championInfoSource: source,
          }),
        },
      }),
    }
  }

  it('builds ARAM: Mayhem’s set from arammayhem.com when that is the chosen source', async () => {
    const { service, stats, mayhemBuild } = setup({ source: 'arammayhem' })
    expect((await service.importItemSet(26)).ok).toBe(true)
    expect(mayhemBuild).toHaveBeenCalledWith(26)
    expect(stats.opgg.getBuild).not.toHaveBeenCalled()
    // Another mode keeps using OP.GG.
    await service.importItemSetFor(26, { mode: 'aram' })
    expect(stats.opgg.getBuild).toHaveBeenCalledTimes(1)
  })

  it('writes the list back with the player’s sets and the new one', async () => {
    const { service, lcu } = setup()
    expect(await service.importItemSet(26)).toEqual({ ok: true, title: `${SET_PREFIX}Zilean` })
    const [uri, body] = lcu.put.mock.calls[0]
    expect(uri).toBe('/lol-item-sets/v1/item-sets/99/sets')
    expect(body.accountId).toBe(1)
    expect(body.itemSets.map((s) => s.title)).toEqual(['Aram - Thresh', `${SET_PREFIX}Zilean`])
  })

  it('says so in the champion select chat when asked, and never otherwise', async () => {
    const on = setup({ chatNote: true })
    expect(await on.service.importItemSet(26)).toMatchObject({ ok: true })
    expect(on.lcu.post).toHaveBeenCalledTimes(1)
    expect(on.lcu.post).toHaveBeenCalledWith(
      '/lol-chat/v1/conversations/abc123@champ-select.eu1.pvp.net/messages',
      { body: '[League Tool] Zilean - Item Set ✔', type: 'celebration' },
    )

    const off = setup()
    await off.service.importItemSet(26)
    expect(off.lcu.post).not.toHaveBeenCalled()

    vi.useFakeTimers()
    const noRoom = setup({ chatNote: true, rooms: [{ id: 'club@x.pvp.net', type: 'club' }] })
    const imported = noRoom.service.importItemSet(26)
    await vi.runAllTimersAsync()
    expect(await imported).toMatchObject({ ok: true })
    vi.useRealTimers()
    expect(noRoom.lcu.post).not.toHaveBeenCalled()
  })

  it('still succeeds when the chat refuses the line', async () => {
    const t = setup({ chatNote: true })
    t.lcu.post.mockRejectedValue(new Error('no'))
    expect(await t.service.importItemSet(26)).toMatchObject({ ok: true })
  })

  it('writes nothing when the client’s list cannot be read', async () => {
    const { service, lcu } = setup()
    lcu.get.mockImplementation(async (uri) =>
      uri.includes('current-summoner') ? { summonerId: 99 } : {},
    )
    expect(await service.importItemSet(26)).toMatchObject({ ok: false })
    expect(lcu.put).not.toHaveBeenCalled()
  })

  it.each([[0], ['26'], [null], [undefined]])('refuses champion %s', async (id) => {
    const { service, lcu } = setup()
    expect(await service.importItemSet(id)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' },
    })
    expect(lcu.put).not.toHaveBeenCalled()
  })

  it('reports it when the build or the client fails', async () => {
    const a = setup()
    a.stats.opgg.getBuild.mockRejectedValue(new Error('x'))
    expect(await a.service.importItemSet(26)).toMatchObject({ ok: false })
    const b = setup()
    b.lcu.put.mockRejectedValue(new Error('500 secret'))
    expect(await b.service.importItemSet(26)).toEqual({
      ok: false,
      error: { code: 'FAILED', message: 'The League client did not accept the item set.' },
    })
  })

  it('does not let two imports read and write at the same time', async () => {
    const { service, lcu } = setup()
    const order = []
    lcu.put.mockImplementation(async () => {
      order.push('put')
    })
    lcu.get.mockImplementation(async (uri) => {
      if (!uri.includes('current-summoner')) order.push('read')
      return uri.includes('current-summoner') ? { summonerId: 1 } : { itemSets: [] }
    })
    await Promise.all([service.importItemSet(26), service.importItemSet(26)])
    expect(order).toEqual(['read', 'put', 'read', 'put'])
  })

  it('imports for the mode the page chose: the build of that mode, on that mode’s map', async () => {
    const { service, lcu, stats } = setup()
    expect(await service.importItemSetFor(26, { mode: 'rift', position: 'support' })).toMatchObject(
      { ok: true },
    )
    expect(stats.opgg.getBuild).toHaveBeenCalledWith(26, { mode: 'ranked', position: 'support' })
    expect(lcu.put.mock.calls[0][1].itemSets.at(-1).associatedMaps).toEqual([11])
    await service.importItemSetFor(26, { mode: 'aram' })
    expect(stats.opgg.getBuild).toHaveBeenLastCalledWith(26, { mode: 'aram', position: null })
    expect(lcu.put.mock.calls[1][1].itemSets.at(-1).associatedMaps).toEqual([12])
  })

  it('imports Arena’s build on Arena’s map, with the prismatic items as their own block', async () => {
    const { service, lcu, stats } = setup()
    stats.opgg.getArenaChampion = vi.fn(async () => ({ build: BUILD }))
    expect(await service.importItemSetFor(26, { mode: 'arena' })).toMatchObject({ ok: true })
    expect(stats.opgg.getArenaChampion).toHaveBeenCalledWith(26)
    expect(stats.opgg.getBuild).not.toHaveBeenCalled()
    const set = lcu.put.mock.calls[0][1].itemSets.at(-1)
    expect(set.associatedMaps).toEqual([30])
    expect(set.blocks.map((b) => b.type)).toContain('Prismatic items')
    expect(set.blocks.map((b) => b.type)).not.toContain('Last items')
  })

  it.each([
    ['Summoner’s Rift without a role', { mode: 'rift' }],
    ['a mode without data of its own', { mode: 'mayhem' }],
    ['a role in ARAM', { mode: 'aram', position: 'top' }],
    ['nothing', undefined],
  ])('refuses %s for a page request', async (_, request) => {
    const { service, lcu } = setup()
    expect(await service.importItemSetFor(26, request)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' },
    })
    expect(lcu.put).not.toHaveBeenCalled()
  })
})
