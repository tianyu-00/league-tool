import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SgpError } from './errors.js'
import { createRateLimiter } from './rate-limit.js'

const HOST = 'https://euw-red.lol.sgp.pvp.net'
const OTHER = 'https://euc1-red.pp.sgp.pvp.net'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('SGP rate limiter', () => {
  it('runs requests to one host one at a time, at least minIntervalMs apart', async () => {
    const limiter = createRateLimiter({ minIntervalMs: 300 })
    const started = []
    const task = (n) => async () => {
      started.push([n, Date.now()])
      return n
    }
    const t0 = Date.now()
    const all = Promise.all([1, 2, 3].map((n) => limiter.schedule(HOST, task(n))))
    await vi.advanceTimersByTimeAsync(1000)
    expect(await all).toEqual([1, 2, 3])
    expect(started.map(([n, at]) => [n, at - t0])).toEqual([
      [1, 0],
      [2, 300],
      [3, 600],
    ])
  })

  it('does not hold back requests to a different host', async () => {
    const limiter = createRateLimiter({ minIntervalMs: 300 })
    await limiter.schedule(HOST, async () => 'a')
    const t0 = Date.now()
    await limiter.schedule(OTHER, async () => 'b')
    expect(Date.now() - t0).toBe(0)
  })

  it('pauses a host after a 429 and fails fast while paused', async () => {
    const limiter = createRateLimiter({ minIntervalMs: 0 })
    const limited = new SgpError('429', { code: 'RATE_LIMITED', status: 429, retryAfterMs: 5000 })
    await expect(
      limiter.schedule(HOST, async () => {
        throw limited
      }),
    ).rejects.toBe(limited)

    const task = vi.fn(async () => 'ok')
    await expect(limiter.schedule(HOST, task)).rejects.toMatchObject({ code: 'RATE_LIMITED' })
    expect(task).not.toHaveBeenCalled()
    expect(limiter.pausedFor(HOST)).toBe(5000)

    await vi.advanceTimersByTimeAsync(5000)
    await expect(limiter.schedule(HOST, task)).resolves.toBe('ok')
  })

  it('rejects at once when too many requests are already queued', async () => {
    const limiter = createRateLimiter({ minIntervalMs: 1000, maxQueue: 2 })
    const queued = [limiter.schedule(HOST, async () => 1), limiter.schedule(HOST, async () => 2)]
    await expect(limiter.schedule(HOST, async () => 3)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    })
    await vi.advanceTimersByTimeAsync(2000)
    expect(await Promise.all(queued)).toEqual([1, 2])
  })
})
