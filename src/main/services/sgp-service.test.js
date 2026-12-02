import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { createRateLimiter } from '../sgp/rate-limit.js'
import { createSgpService } from './sgp-service.js'

const PUUID_A = '11111111-1111-1111-1111-111111111111'
const PUUID_B = '22222222-2222-2222-2222-222222222222'

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const text = (body, status) =>
  new Response(body, { status, headers: { 'content-type': 'text/plain' } })

const HISTORY = {
  games: [
    {
      metadata: { match_id: 'EUW1_1', product: 'lol' },
      json: {
        gameId: 1,
        queueId: 420,
        gameCreation: 1700000000000,
        gameDuration: 1800,
        mapId: 11,
        participants: [],
      },
    },
  ],
}
const summoner = (puuid) => ({ puuid, level: 30, profileIconId: 1, privacy: 'PUBLIC' })

/** Fake LCU answering the config, chat and token paths the service reads. */
function fakeLcu() {
  let rsoIssued = 0
  return {
    get: vi.fn(async (path) => {
      if (path.endsWith('league_edge.url')) return 'https://euw-red.lol.sgp.pvp.net'
      if (path.endsWith('player_platform_edge.url')) return 'https://euc1-red.pp.sgp.pvp.net'
      if (path === '/lol-chat/v1/me') return { platformId: 'EUW1' }
      if (path === '/entitlements/v1/token') return { accessToken: `rso-${++rsoIssued}` }
      if (path === '/lol-league-session/v1/league-session-token') return 'session-1'
      throw new Error(`unexpected ${path}`)
    }),
  }
}

function fakeClientState() {
  const emitter = new EventEmitter()
  let state = { status: 'disconnected', summoner: null, phase: null }
  return {
    get: () => state,
    onChange: (fn) => (emitter.on('change', fn), () => emitter.off('change', fn)),
    set(next) {
      state = next
      emitter.emit('change', state)
    },
    login(puuid) {
      this.set({ status: 'connected', summoner: { puuid }, phase: 'None' })
    },
  }
}

/** fetch that answers by host/path, so the test does not depend on request order. */
function fakeFetch(handler) {
  return vi.fn(async (url, init) => handler(new URL(url), init.headers.Authorization))
}

function setup(handler) {
  const lcu = fakeLcu()
  const clientState = fakeClientState()
  const fetchImpl = fakeFetch(handler)
  const service = createSgpService({
    lcu,
    clientState,
    fetchImpl,
    limiter: createRateLimiter({ minIntervalMs: 0 }),
  })
  const statuses = []
  service.onStatusChange((s) => statuses.push(s.state))
  return { service, clientState, fetchImpl, lcu, statuses }
}

const healthy = (url) =>
  url.pathname.startsWith('/match-history-query/')
    ? json(HISTORY)
    : json(summoner(url.pathname.split('/').pop()))

describe('SGP service', () => {
  it('is unavailable until a player is logged in, then checks both hosts once', async () => {
    const { service, clientState, fetchImpl, statuses } = setup(healthy)
    expect(service.getStatus()).toEqual({ state: 'unavailable', region: null, error: null })

    clientState.login(PUUID_A)
    await vi.waitFor(() => expect(service.getStatus().state).toBe('ok'))
    expect(service.getStatus()).toEqual({ state: 'ok', region: 'EUW1', error: null })
    expect(statuses).toEqual(['checking', 'ok'])

    const calls = fetchImpl.mock.calls.map(([url, init]) => [
      new URL(url).host,
      init.headers.Authorization,
    ])
    expect(calls).toEqual([
      ['euc1-red.pp.sgp.pvp.net', 'Bearer rso-1'],
      ['euw-red.lol.sgp.pvp.net', 'Bearer session-1'],
    ])

    // Further client state updates for the same player (e.g. phase changes) do not re-check.
    clientState.set({ status: 'connected', summoner: { puuid: PUUID_A }, phase: 'Lobby' })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('reports errors in plain words and recovers on Check again', async () => {
    let refuse = true
    const { service, clientState } = setup((url) =>
      refuse ? text('RBAC: access denied', 403) : healthy(url),
    )
    clientState.login(PUUID_A)
    await vi.waitFor(() => expect(service.getStatus().state).toBe('error'))
    expect(service.getStatus().error).toMatch(/refused the request \(403\)/)
    expect(service.getStatus().error).not.toMatch(/rso-|session-/)

    refuse = false
    await service.check()
    expect(service.getStatus().state).toBe('ok')
  })

  it('drops tokens and cached results on logout and account change', async () => {
    const { service, clientState, fetchImpl, lcu } = setup(healthy)
    clientState.login(PUUID_A)
    await vi.waitFor(() => expect(service.getStatus().state).toBe('ok'))

    clientState.set({ status: 'disconnected', summoner: null, phase: null })
    expect(service.getStatus().state).toBe('unavailable')
    await expect(service.getOwnMatchHistory()).rejects.toMatchObject({ code: 'NO_TOKEN' })

    clientState.login(PUUID_B)
    await vi.waitFor(() => expect(service.getStatus().state).toBe('ok'))
    // New requests for the new account (not served from A's cache), with freshly fetched tokens.
    const paths = fetchImpl.mock.calls.map(([url]) => new URL(url).pathname)
    expect(paths.filter((p) => p.includes(PUUID_B))).toHaveLength(2)
    const tokenFetches = lcu.get.mock.calls.filter(([p]) => p === '/entitlements/v1/token')
    expect(tokenFetches).toHaveLength(2)
  })

  it('a check that finishes after logout does not overwrite the new state', async () => {
    let release
    const { service, clientState } = setup(
      (url) => new Promise((resolve) => (release = () => resolve(healthy(url)))),
    )
    clientState.login(PUUID_A)
    await vi.waitFor(() => expect(release).toBeTypeOf('function'))
    clientState.set({ status: 'disconnected', summoner: null, phase: null })
    release()
    await new Promise((r) => setTimeout(r, 20))
    expect(service.getStatus().state).toBe('unavailable')
  })
})
