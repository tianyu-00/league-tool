import { describe, expect, it, vi } from 'vitest'
import { StatsError } from '../stats/errors.js'
import { createUpdateService } from './update-service.js'

const release = (version) => ({
  kind: 'release',
  tag: `v${version}`,
  version,
  url: `https://github.com/someone/thing/releases/tag/v${version}`,
  name: `Version ${version}`,
  publishedAt: '2026-12-05T10:00:00Z',
})

function setup({ latest = release('0.27.0'), current = '0.26.1', onStart = true } = {}) {
  const client = {
    latest: vi.fn(async () => {
      if (latest instanceof Error) throw latest
      return latest
    }),
    forget: vi.fn(),
  }
  const scheduled = []
  const service = createUpdateService({
    client,
    currentVersion: current,
    settings: { get: () => ({ checkUpdatesOnStart: onStart }) },
    now: () => 1234,
    schedule: (fn, ms) => scheduled.push([fn, ms]),
    log: () => {},
  })
  return { client, service, scheduled }
}

describe('the update check', () => {
  it('starts idle, and says a newer release is available with its page', async () => {
    const t = setup()
    expect(t.service.get()).toMatchObject({ status: 'idle', current: '0.26.1', available: false })
    const state = await t.service.check()
    expect(state).toMatchObject({
      status: 'ready',
      available: true,
      none: false,
      checkedAt: 1234,
      latest: { version: '0.27.0', url: 'https://github.com/someone/thing/releases/tag/v0.27.0' },
    })
  })

  it('says the app is up to date when the release is the same or older', async () => {
    expect((await setup({ latest: release('0.26.1') }).service.check()).available).toBe(false)
    expect((await setup({ latest: release('0.25.0') }).service.check()).available).toBe(false)
  })

  it('says when there is no release to read', async () => {
    const state = await setup({ latest: { kind: 'none' } }).service.check()
    expect(state).toMatchObject({ status: 'ready', none: true, available: false, latest: null })
  })

  it('turns a failure into words for the player, and recovers on the next check', async () => {
    const t = setup({ latest: new StatsError('x', { code: 'NETWORK' }) })
    expect(await t.service.check()).toMatchObject({
      status: 'failed',
      error: 'Could not reach GitHub.',
    })
    const limited = setup({ latest: new StatsError('x', { code: 'RATE_LIMITED' }) })
    expect((await limited.service.check()).error).toMatch(/limiting requests/)
    t.client.latest.mockResolvedValueOnce(release('0.27.0'))
    expect(await t.service.check()).toMatchObject({ status: 'ready', error: null, available: true })
  })

  it('asks GitHub again on every check, and shares a check that is already running', async () => {
    const t = setup()
    const first = t.service.check()
    const second = t.service.check()
    expect(second).toBe(first)
    await first
    expect(t.client.latest).toHaveBeenCalledTimes(1)
    expect(t.client.forget).toHaveBeenCalledTimes(1)
    await t.service.check()
    expect(t.client.latest).toHaveBeenCalledTimes(2)
  })

  it('tells listeners when it starts and when it has an answer', async () => {
    const t = setup()
    const seen = []
    t.service.onChange((s) => seen.push(s.status))
    await t.service.check()
    expect(seen).toEqual(['checking', 'ready'])
  })

  it('checks once after the app starts, only when the player has not turned that off', async () => {
    const on = setup({ onStart: true })
    on.service.start()
    expect(on.scheduled).toHaveLength(1)
    expect(on.client.latest).not.toHaveBeenCalled() // not until the delay is over
    on.scheduled[0][0]()
    await vi.waitFor(() => expect(on.client.latest).toHaveBeenCalledTimes(1))

    const off = setup({ onStart: false })
    off.service.start()
    off.scheduled[0][0]()
    await new Promise((r) => setTimeout(r, 5))
    expect(off.client.latest).not.toHaveBeenCalled()
  })
})
