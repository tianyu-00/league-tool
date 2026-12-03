import { describe, expect, it, vi } from 'vitest'
import { parseRetryAfter, createSgpClient } from './client.js'
import { createRegion } from './hosts.js'
import { createRateLimiter } from './rate-limit.js'
import { createTokenProvider } from './tokens.js'

const REGION = createRegion({
  leagueEdgeUrl: 'https://euw-red.lol.sgp.pvp.net',
  platformEdgeUrl: 'https://euc1-red.pp.sgp.pvp.net',
  platformId: 'EUW1',
})
const PUUID = '9fbce536-05f7-5120-bf20-2b11b5c10ef4'

// Raw summoner-ledge response shape (docs/sgp.md); values invented.
const RAW_SUMMONER = {
  id: 1,
  puuid: PUUID,
  accountId: 2,
  name: '',
  internalName: '',
  profileIconId: 29,
  level: 123,
  expPoints: 10,
  levelAndXpVersion: 3,
  revisionId: 4,
  revisionDate: 1700000000000,
  lastGameDate: 1700000000000,
  nameChangeFlag: false,
  unnamed: false,
  privacy: 'PUBLIC',
  expToNextLevel: 100,
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const text = (body, status, headers = {}) =>
  new Response(body, { status, headers: { 'content-type': 'text/plain', ...headers } })

function setup(responses) {
  const queue = [...responses]
  const fetchImpl = vi.fn(async () => {
    const next = queue.shift()
    if (next instanceof Error) throw next
    return next
  })
  let issued = 0
  const fetchToken = vi.fn(async (kind) => `${kind}-token-${++issued}`)
  const tokens = createTokenProvider({ fetchToken })
  let region = REGION
  // No spacing between requests so the tests stay fast; the limiter has its own tests.
  const limiter = createRateLimiter({ minIntervalMs: 0 })
  const client = createSgpClient({
    tokens,
    getRegion: () => region,
    fetchImpl,
    limiter,
    retryDelayMs: 0,
    log: () => {},
  })
  return { client, fetchImpl, fetchToken, setRegion: (r) => (region = r) }
}

describe('SGP client', () => {
  it('calls the league edge with the session token and returns only the normalised fields', async () => {
    const { client, fetchImpl } = setup([json(RAW_SUMMONER)])
    const summoner = await client.getSummoner(PUUID)

    expect(summoner).toEqual({
      puuid: PUUID,
      level: 123,
      profileIconId: 29,
      privacy: 'PUBLIC',
      lastGameAt: 1700000000000,
    })
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe(
      `https://euw-red.lol.sgp.pvp.net/summoner-ledge/v1/regions/euw1/summoners/puuid/${PUUID}`,
    )
    expect(init.headers.Authorization).toBe('Bearer session-token-1')
    expect(init.redirect).toBe('error')
  })

  it('refreshes the token and retries once after a 403', async () => {
    const { client, fetchImpl } = setup([text('RBAC: access denied', 403), json(RAW_SUMMONER)])
    await expect(client.getSummoner(PUUID)).resolves.toMatchObject({ level: 123 })
    expect(fetchImpl.mock.calls.map(([, init]) => init.headers.Authorization)).toEqual([
      'Bearer session-token-1',
      'Bearer session-token-2',
    ])
  })

  it('reports a second 403 as HTTP with the short plain-text reason', async () => {
    const { client } = setup([text('RBAC: access denied', 403), text('RBAC: access denied', 403)])
    const error = await client.getSummoner(PUUID).catch((e) => e)
    expect(error).toMatchObject({ name: 'SgpError', code: 'HTTP', status: 403 })
    expect(error.message).toContain('RBAC: access denied')
    expect(error.message).not.toContain('token')
  })

  it('maps 429 to RATE_LIMITED with Retry-After', async () => {
    const { client } = setup([text('slow down', 429, { 'retry-after': '7' })])
    await expect(client.getSummoner(PUUID)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      retryAfterMs: 7000,
    })
  })

  it('maps an unexpected shape or invalid JSON to INVALID_RESPONSE without quoting values', async () => {
    const { client } = setup([
      json({ ...RAW_SUMMONER, level: 'secret-looking-value' }),
      new Response('<html>', { status: 200 }),
    ])
    const shape = await client.getSummoner(PUUID).catch((e) => e)
    expect(shape).toMatchObject({ code: 'INVALID_RESPONSE' })
    expect(shape.message).toContain('level')
    expect(shape.message).not.toContain('secret-looking-value')
    await expect(client.getSummoner(PUUID)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })

  it('maps network failures and timeouts (after one retry each)', async () => {
    const timeout = () => Object.assign(new Error('timed out'), { name: 'TimeoutError' })
    const failed = () => new TypeError('fetch failed')
    const { client, fetchImpl } = setup([failed(), failed(), timeout(), timeout()])
    await expect(client.getSummoner(PUUID)).rejects.toMatchObject({ code: 'NETWORK' })
    await expect(client.getSummoner(PUUID)).rejects.toMatchObject({ code: 'TIMEOUT' })
    expect(fetchImpl).toHaveBeenCalledTimes(4)
  })

  it('retries once when there is no answer or a 5xx, but not on a 4xx', async () => {
    const { client, fetchImpl } = setup([
      new TypeError('fetch failed'),
      json(RAW_SUMMONER),
      text('oops', 500),
      json(RAW_SUMMONER),
      text('nope', 404),
    ])
    await expect(client.getSummoner(PUUID)).resolves.toMatchObject({ puuid: PUUID })
    client.clearCache()
    await expect(client.getSummoner(PUUID)).resolves.toMatchObject({ puuid: PUUID })
    client.clearCache()
    await expect(client.getSummoner(PUUID)).rejects.toMatchObject({ code: 'HTTP', status: 404 })
    expect(fetchImpl).toHaveBeenCalledTimes(5)
  })

  it('sends nothing for a malformed puuid or a region without hosts', async () => {
    const { client, fetchImpl, fetchToken, setRegion } = setup([])
    await expect(client.getSummoner('../../admin')).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    setRegion(null)
    await expect(client.getSummoner(PUUID)).rejects.toMatchObject({ code: 'UNSUPPORTED_REGION' })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(fetchToken).not.toHaveBeenCalled()
  })
})

describe('SGP match history', () => {
  // Raw match-history-query SUMMARY shape (docs/sgp.md), trimmed; values invented.
  const RAW_HISTORY = {
    games: [
      {
        metadata: { match_id: 'EUW1_42', product: 'lol', participants: [PUUID] },
        json: {
          gameId: 42,
          queueId: 420,
          gameCreation: 1700000000000,
          gameDuration: 1834,
          gameMode: 'CLASSIC',
          participants: [{ puuid: PUUID, championId: 1 }],
        },
      },
    ],
  }

  it('asks again for a page marked fresh, though the cached one is still valid', async () => {
    const newer = {
      games: [
        {
          ...RAW_HISTORY.games[0],
          metadata: { ...RAW_HISTORY.games[0].metadata, match_id: 'EUW1_43' },
        },
      ],
    }
    const { client, fetchImpl } = setup([json(RAW_HISTORY), json(newer)])
    expect((await client.getMatchHistoryPage(PUUID, { count: 1 })).games[0].matchId).toBe('EUW1_42')
    // a repeat is served from the cache: right after a game that would hide the new game
    expect((await client.getMatchHistoryPage(PUUID, { count: 1 })).games[0].matchId).toBe('EUW1_42')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(
      (await client.getMatchHistoryPage(PUUID, { count: 1, fresh: true })).games[0].matchId,
    ).toBe('EUW1_43')
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('calls the platform edge with the RSO token and returns normalised games', async () => {
    const { client, fetchImpl } = setup([json(RAW_HISTORY)])
    const page = await client.getMatchHistoryPage(PUUID, { start: 0, count: 1 })
    expect(page.games).toHaveLength(1)
    expect(page.games[0]).toMatchObject({
      matchId: 'EUW1_42',
      gameId: 42,
      queueId: 420,
      gameMode: 'CLASSIC',
      startedAt: 1700000000000,
      durationSec: 1834,
      teams: [],
    })
    // Full participant normalisation is covered in schemas.test.js.
    expect(page.games[0].participants[0]).toMatchObject({ puuid: PUUID, championId: 1, kills: 0 })
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe(
      `https://euc1-red.pp.sgp.pvp.net/match-history-query/v1/products/lol/player/${PUUID}/SUMMARY?startIndex=0&count=1`,
    )
    expect(init.headers.Authorization).toBe('Bearer rso-token-1')
  })

  it('filters by queue with a q_<id> tag', async () => {
    const { client, fetchImpl } = setup([json({ games: [] })])
    await client.getMatchHistoryPage(PUUID, { count: 20, queueId: 420 })
    expect(fetchImpl.mock.calls[0][0]).toMatch(/SUMMARY\?startIndex=0&count=20&tag=q_420$/)
  })

  it('sends nothing for an invalid page', async () => {
    const { client, fetchImpl } = setup([])
    const invalid = [{ count: 0 }, { count: 51 }, { start: -1 }, { count: 1.5 }, { queueId: '420' }]
    for (const page of invalid) {
      await expect(client.getMatchHistoryPage(PUUID, page)).rejects.toMatchObject({
        code: 'INVALID_INPUT',
      })
    }
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('SGP client with cache and rate limiter', () => {
  it('serves a repeat request from the cache until clearCache()', async () => {
    const { client, fetchImpl } = setup([json(RAW_SUMMONER), json({ ...RAW_SUMMONER, level: 124 })])
    expect((await client.getSummoner(PUUID)).level).toBe(123)
    expect((await client.getSummoner(PUUID)).level).toBe(123)
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    client.clearCache()
    expect((await client.getSummoner(PUUID)).level).toBe(124)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('after a 429, the next request fails without being sent', async () => {
    const { client, fetchImpl } = setup([text('slow down', 429, { 'retry-after': '60' })])
    await expect(client.getSummoner(PUUID)).rejects.toMatchObject({ code: 'RATE_LIMITED' })
    await expect(client.getSummoner(PUUID)).rejects.toMatchObject({ code: 'RATE_LIMITED' })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })
})

describe('parseRetryAfter', () => {
  it('reads seconds and HTTP dates, and falls back to 30 s', () => {
    expect(parseRetryAfter('7')).toBe(7000)
    expect(
      parseRetryAfter('Wed, 02 Dec 2026 12:00:10 GMT', Date.parse('Wed, 02 Dec 2026 12:00:00 GMT')),
    ).toBe(10_000)
    expect(parseRetryAfter(null)).toBe(30_000)
    expect(parseRetryAfter('soon')).toBe(30_000)
  })
})
