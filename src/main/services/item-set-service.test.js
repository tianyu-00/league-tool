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
  it('has a block per group with the most played option, items as strings, for Howling Abyss', () => {
    const set = buildItemSet(BUILD, { championId: 26, championName: 'Zilean' })
    expect(set.title).toBe(`${SET_PREFIX}Zilean`)
    expect(set.associatedChampions).toEqual([26])
    expect(set.associatedMaps).toEqual([12])
    expect(set.blocks.map((b) => b.type)).toEqual([
      'Starting items',
      'Core items',
      'Boots',
      'Last items',
    ])
    expect(set.blocks[1].items).toEqual([
      { id: '3157', count: 1 },
      { id: '3020', count: 1 },
      { id: '3102', count: 1 },
    ])
    expect(set.blocks[3].items).toHaveLength(5)
  })

  it('leaves out a group without data', () => {
    const set = buildItemSet({ ...BUILD, boots: [] }, { championId: 1, championName: 'Annie' })
    expect(set.blocks.map((b) => b.type)).not.toContain('Boots')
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
  function setup({ sets = [theirs('Aram - Thresh')], summoner = { summonerId: 99 } } = {}) {
    const lcu = {
      get: vi.fn(async (uri) =>
        uri.includes('current-summoner') ? summoner : { accountId: 1, itemSets: sets },
      ),
      put: vi.fn(async () => ({})),
    }
    const stats = { opgg: { getBuild: vi.fn(async () => BUILD) } }
    const gameData = { names: vi.fn(async () => ({ 26: 'Zilean' })) }
    return { lcu, stats, service: createItemSetService({ lcu, gameData, stats }) }
  }

  it('writes the list back with the player’s sets and the new one', async () => {
    const { service, lcu } = setup()
    expect(await service.importItemSet(26)).toEqual({ ok: true, title: `${SET_PREFIX}Zilean` })
    const [uri, body] = lcu.put.mock.calls[0]
    expect(uri).toBe('/lol-item-sets/v1/item-sets/99/sets')
    expect(body.accountId).toBe(1)
    expect(body.itemSets.map((s) => s.title)).toEqual(['Aram - Thresh', `${SET_PREFIX}Zilean`])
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
})
