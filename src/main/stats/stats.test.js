import { describe, expect, it, vi } from 'vitest'
import { createStatsClient } from './index.js'
import { createHostLimiter } from './limiter.js'

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  })

const AUGMENTS = { data: [{ id: 2087, tier: 0, performance: 91.8, popular: 1.37 }] }
const BUILD = { data: { summary: { id: 22, average_stats: { play: 10 } } } }

function setup(responses, options = {}) {
  const queue = [...responses]
  const fetchImpl = vi.fn(async () => {
    const next = queue.shift()
    if (next instanceof Error) throw next
    return next
  })
  const stats = createStatsClient({
    fetchImpl,
    limiter: createHostLimiter({ minIntervalMs: 0 }),
    retryDelayMs: 0,
    log: () => {},
    ...options,
  })
  return { stats, fetchImpl }
}

describe('stats client', () => {
  it('asks OP.GG for the build, augments and tiers, and arammayhem.com for combos', async () => {
    const { stats, fetchImpl } = setup([
      json(BUILD),
      json(BUILD),
      json(BUILD),
      json(BUILD),
      json(AUGMENTS),
      json({ data: [{ champion_id: 4, tier: 1, rank: 1 }] }),
      json({ rows: [] }),
    ])
    await stats.opgg.getBuild(22)
    await stats.opgg.getBuild(22, { region: 'EUW', tier: 'all' })
    await stats.opgg.getBuild(22, { mode: 'ranked', position: 'adc' })
    await stats.opgg.getBuild(22, { mode: 'urf' })
    await stats.opgg.getAugments(22)
    await stats.opgg.getChampionTiers()
    await stats.arammayhem.getCombos()
    const urls = fetchImpl.mock.calls.map(([url]) => url)
    expect(urls).toEqual([
      'https://lol-api-champion.op.gg/api/global/champions/aram/22/none?tier=emerald_plus',
      'https://lol-api-champion.op.gg/api/EUW/champions/aram/22/none?tier=all',
      'https://lol-api-champion.op.gg/api/global/champions/ranked/22/adc?tier=emerald_plus',
      'https://lol-api-champion.op.gg/api/global/champions/urf/22/none?tier=emerald_plus',
      'https://lol-api-champion.op.gg/api/contents/stats/champions/22/aram-augments',
      'https://lol-api-champion.op.gg/api/contents/tiers?type=aram_mayhem',
      'https://arammayhem.com/data/v1/latest/combos.json',
    ])
    // Nothing that identifies the player: no cookies, no credentials, only the app name.
    const [, init] = fetchImpl.mock.calls[0]
    expect(Object.keys(init.headers).sort()).toEqual(['Accept', 'User-Agent'])
    expect(init.credentials).toBeUndefined()
  })

  it('refuses malformed input without sending anything', () => {
    const { stats, fetchImpl } = setup([])
    for (const bad of [0, -1, 1.5, '22', 22.0e6, null]) {
      expect(() => stats.opgg.getAugments(bad)).toThrow(/champion id/)
    }
    expect(() => stats.opgg.getBuild(22, { tier: '../x' })).toThrow(/filter/)
    expect(() => stats.opgg.getBuild(22, { region: 'a/b' })).toThrow(/filter/)
    // a role is needed for Summoner's Rift, and only the known modes and roles go in the address
    expect(() => stats.opgg.getBuild(22, { mode: 'ranked' })).toThrow(/mode or position/)
    expect(() => stats.opgg.getBuild(22, { mode: 'ranked', position: '../x' })).toThrow(
      /mode or position/,
    )
    expect(() => stats.opgg.getBuild(22, { mode: 'arena' })).toThrow(/mode or position/)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('reuses a result instead of asking again, and again after the cache is cleared', async () => {
    const { stats, fetchImpl } = setup([json(AUGMENTS), json(AUGMENTS)])
    await stats.opgg.getAugments(22)
    await stats.opgg.getAugments(22)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    stats.clearCache()
    await stats.opgg.getAugments(22)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('retries once on a server error or a dropped connection, but not on a 404', async () => {
    const { stats, fetchImpl } = setup([
      json({}, 502),
      json(AUGMENTS),
      new TypeError('fetch failed'),
      json(AUGMENTS),
      json({ message: 'not found' }, 404),
    ])
    await expect(stats.opgg.getAugments(22)).resolves.toHaveLength(1)
    await expect(stats.opgg.getAugments(23)).resolves.toHaveLength(1)
    await expect(stats.opgg.getAugments(24)).rejects.toMatchObject({ code: 'HTTP', status: 404 })
    expect(fetchImpl).toHaveBeenCalledTimes(5)
  })

  it('backs off after a 429 instead of hammering the site', async () => {
    const { stats, fetchImpl } = setup([json({}, 429, { 'retry-after': '30' })])
    await expect(stats.opgg.getAugments(22)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      retryAfterMs: 30_000,
    })
    // The host is paused: the next request fails at once, without a fetch.
    await expect(stats.opgg.getAugments(23)).rejects.toMatchObject({ code: 'RATE_LIMITED' })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('turns a bad body into INVALID_RESPONSE: not JSON, wrong shape, too large', async () => {
    const { stats } = setup(
      [
        new Response('<html>maintenance</html>', { status: 200 }),
        json({ data: [{ augment: 1 }] }),
        json(AUGMENTS),
      ],
      { maxBytes: 40 },
    )
    await expect(stats.opgg.getAugments(1)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
    await expect(stats.opgg.getAugments(2)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
    await expect(stats.opgg.getAugments(3)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
})
