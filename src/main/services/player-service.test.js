import { describe, expect, it, vi } from 'vitest'
import { LcuError } from '../lcu/client.js'
import { createPlayerService, parseRiotId } from './player-service.js'

// LCU summoner record (docs/lcu.md); values invented.
const RAW = {
  accountId: 1,
  displayName: '',
  gameName: 'Some Player',
  tagLine: 'EUW',
  internalName: '',
  profileIconId: 29,
  puuid: '11111111-1111-1111-1111-111111111111',
  summonerId: 2,
  summonerLevel: 123,
  privacy: 'PUBLIC',
}

describe('parseRiotId', () => {
  it.each([
    ['Some Player#EUW', { gameName: 'Some Player', tagLine: 'EUW' }],
    ['  Some Player # EUW  ', { gameName: 'Some Player', tagLine: 'EUW' }],
    ['名字#1234', { gameName: '名字', tagLine: '1234' }],
  ])('parses %j', (input, expected) => {
    expect(parseRiotId(input)).toEqual(expected)
  })

  it.each([
    ['no tag', 'Some Player'],
    ['empty name', '#EUW'],
    ['empty tag', 'Some Player#'],
    ['tag too long', 'Some Player#TOOLONG'],
    ['tag with symbols', 'Some Player#E-W'],
    ['name too long', 'abcdefghijklmnopq#EUW'],
    ['control characters', 'Some\u0000Player#EUW'],
    ['# inside the name', 'a#b#TAG1'],
    ['not a string', 42],
  ])('rejects %s', (_, input) => {
    expect(parseRiotId(input)).toBeNull()
  })
})

function setup(get) {
  const lcu = { get: vi.fn(get) }
  return { players: createPlayerService({ lcu }), lcu }
}

describe('player service', () => {
  it('looks up a Riot ID through the LCU and returns the official spelling', async () => {
    const { players, lcu } = setup(async () => RAW)
    const player = await players.lookupPlayer('some player#euw')
    expect(player).toEqual({
      puuid: RAW.puuid,
      gameName: 'Some Player',
      tagLine: 'EUW',
      level: 123,
      profileIconId: 29,
    })
    expect(lcu.get).toHaveBeenCalledWith('/lol-summoner/v1/summoners?name=some%20player%23euw')
  })

  it('maps an unknown Riot ID (404) to NOT_FOUND with a readable message', async () => {
    const { players } = setup(async (path) => {
      throw new LcuError('404', { code: 'HTTP', path, status: 404 })
    })
    const error = await players.lookupPlayer('Nobody#ZZZ').catch((e) => e)
    expect(error).toMatchObject({ name: 'PlayerError', code: 'NOT_FOUND' })
    expect(error.message).toBe('No player called Nobody#ZZZ on this region.')
  })

  it('rejects invalid input without calling the LCU', async () => {
    const { players, lcu } = setup(async () => RAW)
    await expect(players.lookupPlayer('no tag here')).rejects.toMatchObject({
      code: 'INVALID_RIOT_ID',
    })
    await expect(players.getPlayer('../../lol-summoner/v1')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    expect(lcu.get).not.toHaveBeenCalled()
  })

  it("returns another player's ranked standing in the same shape as the player's own", async () => {
    const { players, lcu } = setup(async () => ({
      queueMap: {
        RANKED_SOLO_5x5: {
          tier: 'DIAMOND',
          division: 'IV',
          leaguePoints: 12,
          wins: 40,
          losses: 35,
        },
      },
      highestPreviousSeasonEndTier: 'EMERALD',
      highestPreviousSeasonEndDivision: 'I',
    }))
    const ranked = await players.getPlayerRanked(RAW.puuid)
    expect(lcu.get).toHaveBeenCalledWith(`/lol-ranked/v1/ranked-stats/${RAW.puuid}`)
    expect(ranked).toEqual({
      solo: {
        tier: 'DIAMOND',
        division: 'IV',
        leaguePoints: 12,
        wins: 40,
        losses: 35,
        placementsLeft: null,
      },
      flex: null,
      lastSeasonBest: { tier: 'EMERALD', division: 'I' },
    })
    await expect(players.getPlayerRanked('not a puuid!')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    expect(lcu.get).toHaveBeenCalledTimes(1)
  })

  it('reports a closed client as NOT_CONNECTED and odd answers as FAILED', async () => {
    const closed = setup(async (path) => {
      throw new LcuError('not connected', { code: 'NOT_CONNECTED', path })
    })
    await expect(closed.players.getPlayer(RAW.puuid)).rejects.toMatchObject({
      code: 'NOT_CONNECTED',
    })
    const odd = setup(async () => ({ hello: 'world' }))
    await expect(odd.players.getPlayer(RAW.puuid)).rejects.toMatchObject({ code: 'FAILED' })
  })
})
