import { describe, expect, it } from 'vitest'
import { statColumns, statTable } from './game-stats.js'

const ZERO_STATS = {
  firstBloodKill: false,
  firstBloodAssist: false,
  doubleKills: 0,
  tripleKills: 0,
  quadraKills: 0,
  pentaKills: 0,
  killingSprees: 0,
  largestKillingSpree: 0,
  longestTimeAliveSec: 0,
  timeDeadSec: 0,
  largestCrit: 0,
  physicalToChampions: 0,
  magicToChampions: 0,
  trueToChampions: 0,
  damageDealt: 0,
  damageTaken: 0,
  damageMitigated: 0,
  healing: 0,
  healingOnTeammates: 0,
  shieldingOnTeammates: 0,
  ccTimeSec: 0,
  damageToBuildings: 0,
  damageToObjectives: 0,
  wardsPlaced: 0,
  wardsKilled: 0,
  controlWardsBought: 0,
  goldSpent: 0,
  turretTakedowns: 0,
  inhibitorTakedowns: 0,
  objectivesStolen: 0,
}

const player = (puuid, teamId, fields = {}, stats = {}) => ({
  puuid,
  teamId,
  subteamId: null,
  kills: 1,
  deaths: 1,
  assists: 1,
  cs: 100,
  gold: 10000,
  damageToChampions: 10000,
  visionScore: 0,
  ...fields,
  stats: { ...ZERO_STATS, ...stats },
})

const row = (groups, label) => groups.flatMap((g) => g.rows).find((r) => r.label === label) ?? null

describe('game stats table', () => {
  const game = {
    participants: [
      player('red', 200, { kills: 9 }, { timeDeadSec: 30, firstBloodAssist: true }),
      player('blue', 100, { kills: 4 }, { timeDeadSec: 95, firstBloodKill: true, doubleKills: 1 }),
      player('blue2', 100, { kills: 9 }, { timeDeadSec: 30 }),
    ],
  }
  const players = statColumns(game)
  const groups = statTable(game, players)

  it('orders columns by side and leaves out rows where everyone has 0', () => {
    expect(players.map((p) => p.puuid)).toEqual(['blue', 'blue2', 'red'])
    expect(row(groups, 'Double kills')).not.toBeNull()
    expect(row(groups, 'Penta kills')).toBeNull()
    expect(groups.map((g) => g.title)).not.toContain('Vision')
    // Marked "always": shown even though the values are equal.
    expect(row(groups, 'CS')?.cells.every((c) => !c.best)).toBe(true)
  })

  it('highlights the best value (every tie, the lowest where lower is better)', () => {
    expect(row(groups, 'Kills')?.cells.map((c) => c.best)).toEqual([false, true, true])
    expect(row(groups, 'Time dead')?.cells.map((c) => c.best)).toEqual([false, true, true])
    expect(row(groups, 'Time dead')?.cells[0].text).toBe('1:35')
    expect(row(groups, 'Deaths')?.cells.some((c) => c.best)).toBe(false)
  })

  it('shows first blood as Kill / Assist / – and highlights the taker', () => {
    expect(row(groups, 'First blood')?.cells).toEqual([
      { text: 'Kill', best: true },
      { text: '–', best: false },
      { text: 'Assist', best: false },
    ])
  })
})
