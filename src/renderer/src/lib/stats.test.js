import { describe, expect, it } from 'vitest'
import { computeOverview, recentPlayers, shares } from './stats.js'

const ME = 'me'
let n = 0

/** A 5v5 game where `me` is on blue (100) unless `side` says otherwise. */
function game({
  win = true,
  k = 5,
  d = 2,
  a = 5,
  champ = 1,
  side = 100,
  duration = 1800,
  mates = [],
  foes = [],
} = {}) {
  const player = (puuid, teamId, extra = {}) => ({
    puuid,
    gameName: puuid,
    tagLine: 'EUW',
    championId: 99,
    teamId,
    subteamId: null,
    win: teamId === side ? win : !win,
    kills: 2,
    deaths: 2,
    assists: 2,
    cs: 100,
    damageToChampions: 10000,
    ...extra,
  })
  const other = side === 100 ? 200 : 100
  const allies = [...mates, 'a1', 'a2', 'a3', 'a4'].slice(0, 4)
  const enemies = [...foes, 'e1', 'e2', 'e3', 'e4', 'e5'].slice(0, 5)
  return {
    matchId: `G${++n}`,
    queueId: 420,
    startedAt: 0,
    durationSec: duration,
    teams: [],
    participants: [
      player(ME, side, {
        championId: champ,
        kills: k,
        deaths: d,
        assists: a,
        cs: 180,
        damageToChampions: 20000,
      }),
      ...allies.map((p) => player(p, side)),
      ...enemies.map((p) => player(p, other)),
    ],
  }
}

describe('shares', () => {
  it('computes kill participation and damage share within the player team', () => {
    const g = game({ k: 5, a: 5 }) // team kills: 5 + 4 * 2 = 13; damage 20000 + 4 * 10000
    const me = g.participants[0]
    const s = shares(g, me)
    expect(s.killParticipation).toBeCloseTo(10 / 13)
    expect(s.damageShare).toBeCloseTo(20000 / 60000)
  })
})

describe('computeOverview', () => {
  it('counts results, the current streak, KDA, sides and champions, ignoring remakes', () => {
    const games = [
      game({ win: false, champ: 7, side: 200 }), // newest
      game({ win: false, champ: 7 }),
      game({ win: true, duration: 120 }), // remake: ignored
      game({ win: true, champ: 3 }),
      game({ win: true, k: 10, d: 0, a: 0, champ: 7 }),
    ]
    const o = computeOverview(games, ME)
    expect(o).toMatchObject({ games: 4, wins: 2, losses: 2, winRate: 0.5 })
    expect(o.streak).toEqual({ kind: 'loss', count: 2 })
    expect(o.kda).toBeCloseTo((5 + 5 + 5 + 5 + 5 + 5 + 10) / (2 + 2 + 2 + 0))
    expect(o.sides).toEqual({ blue: 3, red: 1 })
    expect(o.champions[0]).toEqual({ championId: 7, games: 3, wins: 1 })
    expect(o.csPerMinute).toBeCloseTo(6)
  })

  it('has no averages without games and Infinity KDA without deaths', () => {
    expect(computeOverview([], ME)).toMatchObject({
      games: 0,
      winRate: null,
      kda: null,
      streak: null,
    })
    expect(computeOverview([game({ d: 0 })], ME).kda).toBe(Infinity)
  })
})

describe('recentPlayers', () => {
  it('lists players met at least twice, split into teammates and opponents', () => {
    const games = [
      game({ win: true, mates: ['duo'], foes: ['rival'] }),
      game({ win: false, mates: ['duo'], foes: ['rival'] }),
      game({ win: true, mates: ['duo'] }),
      game({ win: true, duration: 60, mates: ['duo'] }), // remake: ignored
    ]
    const { teammates, opponents } = recentPlayers(games, ME)
    expect(teammates[0]).toMatchObject({ puuid: 'duo', games: 3, wins: 2 })
    expect(opponents.find((p) => p.puuid === 'rival')).toMatchObject({ games: 2, wins: 1 })
    // Filler players appear in every game too; only real Riot IDs are listed, sorted by games.
    expect(teammates.every((p) => p.games >= 2)).toBe(true)
  })
})
