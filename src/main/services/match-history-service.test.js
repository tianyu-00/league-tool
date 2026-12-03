import { describe, expect, it, vi } from 'vitest'
import { SgpError } from '../sgp/errors.js'
import { createMatchHistoryService } from './match-history-service.js'
import { PlayerError } from './player-service.js'

const PUUID = '11111111-1111-1111-1111-111111111111'
const game = (n) => ({ matchId: `EUW1_${n}`, participants: [] })

function setup({
  ownPuuid = PUUID,
  pageOf = (count) => Array.from({ length: count }, (_, i) => game(i)),
} = {}) {
  const players = {
    lookupPlayer: vi.fn(async (riotId) => {
      if (riotId === 'Nobody#ZZZ')
        throw new PlayerError('NOT_FOUND', 'No player called Nobody#ZZZ.')
      return { puuid: PUUID, gameName: 'Some Player', tagLine: 'EUW', level: 30, profileIconId: 1 }
    }),
    getPlayer: vi.fn(async (puuid) => ({
      puuid,
      gameName: 'Some Player',
      tagLine: 'EUW',
      level: 30,
      profileIconId: 1,
    })),
    getPlayerRanked: vi.fn(async () => ({ solo: null, flex: null, lastSeasonBest: null })),
  }
  const sgp = {
    getOwnPuuid: vi.fn(() => ownPuuid),
    getMatchHistory: vi.fn(async (_puuid, { count }) => ({ games: pageOf(count) })),
  }
  const gameData = { names: vi.fn(async () => ({ 62: '齐天大圣' })) }
  return { service: createMatchHistoryService({ players, sgp, gameData }), players, sgp, gameData }
}

describe('match history service', () => {
  it('returns results as data, including errors with readable messages', async () => {
    const { service } = setup()
    expect(await service.lookupPlayer('Some Player#EUW')).toMatchObject({
      ok: true,
      player: { puuid: PUUID },
    })
    expect(await service.lookupPlayer('Nobody#ZZZ')).toEqual({
      ok: false,
      error: { code: 'NOT_FOUND', message: 'No player called Nobody#ZZZ.' },
    })
  })

  it('reports hasMore until a page comes back short', async () => {
    const { service, sgp } = setup({
      pageOf: (count) => Array.from({ length: count - 3 }, (_, i) => game(i)),
    })
    const full = setup()
    expect(await full.service.getMatchHistory({ puuid: PUUID, start: 0, count: 10 })).toMatchObject(
      {
        ok: true,
        hasMore: true,
      },
    )
    const short = await service.getMatchHistory({ puuid: PUUID, start: 10, count: 10 })
    expect(short).toMatchObject({ ok: true, hasMore: false })
    expect(short.games).toHaveLength(7)
    expect(sgp.getMatchHistory).toHaveBeenCalledWith(PUUID, { start: 10, count: 10 })
    await service.getMatchHistory({ puuid: PUUID, count: 10, queueId: 420 })
    expect(sgp.getMatchHistory).toHaveBeenLastCalledWith(PUUID, {
      start: 0,
      count: 10,
      queueId: 420,
    })
  })

  it.each([
    ['missing puuid', { start: 0, count: 10 }],
    ['count too large', { puuid: PUUID, count: 21 }],
    ['count zero', { puuid: PUUID, count: 0 }],
    ['negative start', { puuid: PUUID, start: -10 }],
    ['fractional count', { puuid: PUUID, count: 2.5 }],
    ['bad queue id', { puuid: PUUID, queueId: '420&x=1' }],
    ['not an object', 'EUW1_1'],
  ])('rejects a history request with %s without calling SGP', async (_, request) => {
    const { service, sgp } = setup()
    expect(await service.getMatchHistory(request)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' },
    })
    expect(sgp.getMatchHistory).not.toHaveBeenCalled()
  })

  it('passes a fresh request on, and refuses a fresh that is not true or false', async () => {
    const { service, sgp } = setup()
    await service.getMatchHistory({ puuid: PUUID, count: 20, fresh: true })
    expect(sgp.getMatchHistory).toHaveBeenLastCalledWith(PUUID, {
      start: 0,
      count: 20,
      fresh: true,
    })
    sgp.getMatchHistory.mockClear()
    expect(await service.getMatchHistory({ puuid: PUUID, fresh: 'yes' })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' },
    })
    expect(sgp.getMatchHistory).not.toHaveBeenCalled()
  })

  it('maps SGP errors to plain-language messages', async () => {
    const { service, sgp } = setup()
    sgp.getMatchHistory.mockRejectedValueOnce(
      new SgpError('429', { code: 'RATE_LIMITED', retryAfterMs: 5000 }),
    )
    expect(await service.getMatchHistory({ puuid: PUUID })).toEqual({
      ok: false,
      error: { code: 'RATE_LIMITED', message: 'Riot is limiting requests. Try again in 5 s.' },
    })
  })

  it('getPlayer without a puuid returns the logged-in player, or NO_TOKEN when logged out', async () => {
    const { service, players } = setup()
    expect(await service.getPlayer()).toMatchObject({ ok: true, player: { puuid: PUUID } })
    expect(players.getPlayer).toHaveBeenCalledWith(PUUID)
    const loggedOut = setup({ ownPuuid: null })
    expect(await loggedOut.service.getPlayer()).toMatchObject({
      ok: false,
      error: { code: 'NO_TOKEN' },
    })
  })

  it('serves names only for known kinds', async () => {
    const { service, gameData } = setup()
    expect(await service.getNames('champion')).toEqual({ 62: '齐天大圣' })
    expect(await service.getNames('__proto__')).toEqual({})
    expect(await service.getNames(42)).toEqual({})
    expect(gameData.names).toHaveBeenCalledTimes(1)
  })
})
