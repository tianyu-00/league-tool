import { describe, expect, it, vi } from 'vitest'
import { createCache } from './cache.js'

function setup(options) {
  let clock = 0
  const cache = createCache({ now: () => clock, ...options })
  return { cache, advance: (ms) => (clock += ms) }
}

describe('SGP cache', () => {
  it('serves a value until its TTL ends, then loads again', async () => {
    const { cache, advance } = setup()
    const load = vi.fn(async () => ({ n: load.mock.calls.length }))
    expect(await cache.getOrLoad('a', 1000, load)).toEqual({ n: 1 })
    advance(999)
    expect(await cache.getOrLoad('a', 1000, load)).toEqual({ n: 1 })
    advance(1)
    expect(await cache.getOrLoad('a', 1000, load)).toEqual({ n: 2 })
  })

  it('forgets a key on delete, so the next call loads again', async () => {
    const { cache } = setup()
    const load = vi.fn(async () => load.mock.calls.length)
    expect(await cache.getOrLoad('a', 10_000, load)).toBe(1)
    cache.delete('a')
    expect(await cache.getOrLoad('a', 10_000, load)).toBe(2)
  })

  it('shares one load between concurrent callers and does not cache failures', async () => {
    const { cache } = setup()
    const load = vi.fn(async () => 'value')
    const [a, b] = await Promise.all([
      cache.getOrLoad('k', 1000, load),
      cache.getOrLoad('k', 1000, load),
    ])
    expect([a, b]).toEqual(['value', 'value'])
    expect(load).toHaveBeenCalledTimes(1)

    const failing = vi.fn(async () => {
      throw new Error('boom')
    })
    await expect(cache.getOrLoad('f', 1000, failing)).rejects.toThrow('boom')
    await expect(cache.getOrLoad('f', 1000, failing)).rejects.toThrow('boom')
    expect(failing).toHaveBeenCalledTimes(2)
  })

  it('drops the least recently used entry past maxEntries', async () => {
    const { cache } = setup({ maxEntries: 2 })
    const load = (v) => async () => v
    await cache.getOrLoad('a', 1000, load('a'))
    await cache.getOrLoad('b', 1000, load('b'))
    await cache.getOrLoad('a', 1000, load('unused')) // touch a
    await cache.getOrLoad('c', 1000, load('c')) // evicts b, the least recently used
    expect(await cache.getOrLoad('a', 1000, load('unused'))).toBe('a') // a survived
    expect(await cache.getOrLoad('c', 1000, load('unused'))).toBe('c') // c survived
    const reload = vi.fn(async () => 'b2')
    expect(await cache.getOrLoad('b', 1000, reload)).toBe('b2') // b had to be loaded again
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('clear() empties the cache and does not store loads that were still running', async () => {
    const { cache } = setup()
    let release
    const slow = () => new Promise((resolve) => (release = () => resolve('old account')))
    const pending = cache.getOrLoad('me', 1000, slow)
    await vi.waitFor(() => expect(release).toBeTypeOf('function')) // the load has started
    cache.clear()
    release()
    expect(await pending).toBe('old account') // the caller still gets its answer
    expect(cache.size).toBe(0) // but it is not cached for the next account
  })
})
