import { describe, expect, it } from 'vitest'
import { buildTimeline } from './post-game-timeline.js'

const frame = (timestamp, gold, events = []) => ({
  timestamp,
  events,
  participantFrames: Object.fromEntries(
    Object.entries(gold).map(([id, g]) => [
      id,
      { totalGold: g, xp: g / 2, level: 3, minionsKilled: g / 100, jungleMinionsKilled: 1 },
    ]),
  ),
})
const kill = (timestamp, killerId, victimId, assistingParticipantIds = []) => ({
  type: 'CHAMPION_KILL',
  timestamp,
  killerId,
  victimId,
  assistingParticipantIds,
})
// Participants 1 (me) and 2 are on team 100, 3 and 4 on team 200.
const GAME = {
  participants: [1, 2, 3, 4].map((id) => ({ participantId: id, teamId: id < 3 ? 100 : 200 })),
  participantIdentities: [1, 2, 3, 4].map((id) => ({
    participantId: id,
    player: { puuid: `p${id}` },
  })),
}
const TIMELINE = {
  frames: [
    frame(0, { 1: 500, 2: 500, 3: 500, 4: 500 }),
    frame(60000, { 1: 1000, 2: 2000, 3: 1500, 4: 2500 }, [
      {
        type: 'BUILDING_KILL',
        timestamp: 10000,
        killerId: 1,
        victimId: 0,
        assistingParticipantIds: [],
      },
      kill(30000, 1, 3, [2]),
    ]),
    frame(90000, { 1: 1500, 2: 2500, 3: 2000, 4: 3000 }, [kill(80000, 4, 1)]),
  ],
}

describe('buildTimeline', () => {
  it('gives your line, your team’s average and the enemy team’s average', () => {
    const t = buildTimeline(TIMELINE, GAME, 'p1')
    expect(t?.times).toEqual([0, 60, 90])
    expect(t?.metrics.gold).toEqual({
      me: [500, 1000, 1500],
      team: [500, 1500, 2000], // you and 2
      enemy: [500, 2000, 2500], // 3 and 4
    })
  })

  it('counts kills, deaths and assists up to each point, and only the kill events', () => {
    const { metrics } = buildTimeline(TIMELINE, GAME, 'p1')
    expect(metrics.kills.me).toEqual([0, 1, 1]) // the tower kill is not a kill
    expect(metrics.deaths.me).toEqual([0, 0, 1])
    expect(metrics.assists.me).toEqual([0, 0, 0])
    expect(metrics.assists.team).toEqual([0, 0.5, 0.5]) // player 2 assisted once, averaged over 2
  })

  it('uses the right team when the player is on the second one', () => {
    const t = buildTimeline(TIMELINE, GAME, 'p3')
    expect(t?.metrics.gold.me).toEqual([500, 1500, 2000])
    expect(t?.metrics.gold.enemy).toEqual([500, 1500, 2000]) // 1 and 2
  })

  it('leaves out a line with nobody to average', () => {
    const solo = {
      participants: [{ participantId: 1, teamId: 100 }],
      participantIdentities: [{ participantId: 1, player: { puuid: 'p1' } }],
    }
    const t = buildTimeline({ frames: TIMELINE.frames.slice(0, 2) }, solo, 'p1')
    expect(t?.metrics.gold).toMatchObject({ team: null, enemy: null })
    expect(t?.metrics.gold.me).toEqual([500, 1000])
  })

  it('gives nothing for data it cannot use', () => {
    expect(buildTimeline(TIMELINE, GAME, 'someone else')).toBeNull()
    expect(buildTimeline({ frames: [TIMELINE.frames[0]] }, GAME, 'p1')).toBeNull()
    expect(buildTimeline(null, GAME, 'p1')).toBeNull()
    expect(buildTimeline(TIMELINE, {}, 'p1')).toBeNull()
  })
})
