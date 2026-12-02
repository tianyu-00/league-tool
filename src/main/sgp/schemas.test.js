import { describe, expect, it } from 'vitest'
import { matchHistorySchema } from './schemas.js'

// Trimmed copy of the live match-history-query SUMMARY shape (docs/sgp.md); values invented.
function rawParticipant(overrides = {}) {
  return {
    puuid: 'puuid-a',
    riotIdGameName: 'Player A',
    riotIdTagline: 'EUW',
    summonerName: '',
    championId: 62,
    championName: 'MonkeyKing',
    champLevel: 16,
    teamId: 100,
    playerSubteamId: 0,
    win: true,
    kills: 7,
    deaths: 3,
    assists: 11,
    totalMinionsKilled: 180,
    neutralMinionsKilled: 24,
    goldEarned: 12450,
    totalDamageDealtToChampions: 23100,
    visionScore: 31,
    largestMultiKill: 3,
    item0: 3078,
    item1: 0,
    item2: 6610,
    item3: 3047,
    item4: 0,
    item5: 0,
    item6: 3340,
    summoner1Id: 4,
    summoner2Id: 12,
    perks: {
      statPerks: { defense: 5001, flex: 5008, offense: 5005 },
      styles: [
        { description: 'primaryStyle', style: 8000, selections: [{ perk: 8010, var1: 1 }] },
        { description: 'subStyle', style: 8400, selections: [{ perk: 8444 }, { perk: 8451 }] },
      ],
    },
    teamPosition: 'TOP',
    PlayerScore0: 0,
    challenges: { kda: 6 },
    ...overrides,
  }
}

function rawGame(overrides = {}) {
  return {
    metadata: { match_id: 'EUW1_42', product: 'lol', participants: ['puuid-a', 'puuid-b'] },
    json: {
      gameId: 42,
      queueId: 420,
      gameMode: 'CLASSIC',
      mapId: 11,
      gameCreation: 1700000000000,
      gameDuration: 1834,
      gameVersion: '16.23.1',
      teams: [
        {
          teamId: 100,
          win: true,
          bans: [
            { championId: 157, pickTurn: 1 },
            { championId: -1, pickTurn: 2 },
          ],
          objectives: { tower: { first: true, kills: 9 }, dragon: { first: false, kills: 2 } },
        },
        { teamId: 200, win: false, bans: [], objectives: { tower: { first: false, kills: 3 } } },
      ],
      participants: [
        rawParticipant(),
        rawParticipant({ puuid: 'puuid-b', riotIdGameName: 'Player B', teamId: 200, win: false }),
      ],
      ...overrides,
    },
  }
}

const parse = (games) => matchHistorySchema.parse({ games })

describe('match history schema', () => {
  it('normalises a game, its teams and participants', () => {
    const [game] = parse([rawGame()]).games
    expect(game).toMatchObject({
      matchId: 'EUW1_42',
      gameId: 42,
      queueId: 420,
      gameMode: 'CLASSIC',
      mapId: 11,
      startedAt: 1700000000000,
      durationSec: 1834,
    })
    expect(game.teams).toEqual([
      { teamId: 100, win: true, bans: [157], objectives: { tower: 9, dragon: 2 } },
      { teamId: 200, win: false, bans: [], objectives: { tower: 3 } },
    ])
    expect(game.participants[0]).toEqual({
      puuid: 'puuid-a',
      gameName: 'Player A',
      tagLine: 'EUW',
      championId: 62,
      championName: 'MonkeyKing',
      champLevel: 16,
      teamId: 100,
      subteamId: null,
      win: true,
      kills: 7,
      deaths: 3,
      assists: 11,
      cs: 204,
      gold: 12450,
      damageToChampions: 23100,
      visionScore: 31,
      largestMultiKill: 3,
      items: [3078, null, 6610, 3047, null, null, 3340],
      spells: [4, 12],
      augments: [],
      runes: { primaryStyle: 8000, keystone: 8010, subStyle: 8400 },
      position: 'TOP',
    })
    expect(game.participants[1]).toMatchObject({ gameName: 'Player B', teamId: 200, win: false })
  })

  it('handles modes without runes or positions (zeros, empty strings) and Arena subteams', () => {
    const zeroPerks = {
      statPerks: { defense: 0, flex: 0, offense: 0 },
      styles: [
        { description: 'primaryStyle', style: 0, selections: [{ perk: 0 }] },
        { description: 'subStyle', style: 0, selections: [{ perk: 0 }] },
      ],
    }
    const game = rawGame({
      queueId: 2400,
      gameMode: 'KIWI',
      mapId: 12,
      participants: [rawParticipant({ perks: zeroPerks, teamPosition: '', playerSubteamId: 3 })],
    })
    const [participant] = parse([game]).games[0].participants
    expect(participant.runes).toBeNull()
    expect(participant.position).toBeNull()
    expect(participant.subteamId).toBe(3)
  })

  it('reads summoner spells from spell1Id/spell2Id when summoner1Id/2Id are absent, and augments', () => {
    // As Hextech ARAM (queue 2400) reports them on the live client.
    const aram = rawParticipant({
      spell1Id: 4,
      spell2Id: 32,
      playerAugment1: 1019,
      playerAugment2: 2010,
      playerAugment3: 1077,
      playerAugment4: 1373,
      playerAugment5: 0,
      playerAugment6: 0,
    })
    delete aram.summoner1Id
    delete aram.summoner2Id
    const [participant] = parse([rawGame({ participants: [aram] })]).games[0].participants
    expect(participant.spells).toEqual([4, 32])
    expect(participant.augments).toEqual([1019, 2010, 1077, 1373])
  })

  it('fills missing or odd stats with defaults instead of failing the page', () => {
    const odd = rawParticipant({ kills: 'seven', visionScore: undefined, perks: null })
    delete odd.riotIdTagline
    const [participant] = parse([rawGame({ participants: [odd] })]).games[0].participants
    expect(participant).toMatchObject({ kills: 0, visionScore: 0, tagLine: '', runes: null })
  })

  it('rejects a game without its identifiers or times', () => {
    const broken = rawGame()
    delete broken.json.gameCreation
    expect(matchHistorySchema.safeParse({ games: [broken] }).success).toBe(false)
  })

  it('accepts an empty page (past the end of history)', () => {
    expect(parse([])).toEqual({ games: [] })
  })
})
