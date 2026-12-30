import { describe, expect, it, vi } from 'vitest'
import { createItemMaps } from './item-maps.js'

const json = (body) => ({ ok: true, json: async () => body })

describe('item maps', () => {
  it('reads which maps each item is sold on, once', async () => {
    const fetchImpl = vi.fn(async (url) =>
      String(url).endsWith('versions.json')
        ? json(['16.24.1', '16.23.1'])
        : json({ data: { 3026: { maps: { 11: true, 12: false } }, 3031: { maps: { 12: true } } } }),
    )
    const itemMaps = createItemMaps({ fetchImpl })
    const maps = await itemMaps()
    expect(maps?.get(3026)).toEqual(new Set([11]))
    expect(maps?.get(3031)).toEqual(new Set([12]))
    await itemMaps()
    expect(fetchImpl).toHaveBeenCalledTimes(2) // versions + items, then cached
    expect(String(fetchImpl.mock.calls[1][0])).toContain('/16.24.1/')
  })

  it('gives null when the data cannot be had, and tries again next time', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('offline')
    })
    const itemMaps = createItemMaps({ fetchImpl })
    expect(await itemMaps()).toBeNull()
    expect(await itemMaps()).toBeNull()
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })
})
