import { z } from 'zod'

/**
 * The game's progress minute by minute, for the charts on the post-game page: your line, your
 * team's average and the enemy team's average for each stat. A line is null when there is nobody
 * to average (a solo custom game has no enemy; a team of one is just you).
 *
 * @typedef {{ me: number[], team: number[] | null, enemy: number[] | null }} Series
 * @typedef {Object} PostGameTimeline
 * @property {number[]} times  Seconds into the game of each point (0 first, the game's end last).
 * @property {Record<'gold' | 'cs' | 'xp' | 'level' | 'kills' | 'deaths' | 'assists', Series>} metrics
 */

export const TIMELINE_METRICS = /** @type {const} */ ([
  'gold',
  'cs',
  'xp',
  'level',
  'kills',
  'deaths',
  'assists',
])

const num = z.number().catch(0)
const timelineSchema = z.object({
  frames: z.array(
    z.object({
      timestamp: num,
      participantFrames: z
        .record(
          z.string(),
          z.object({
            totalGold: num,
            xp: num,
            level: num,
            minionsKilled: num,
            jungleMinionsKilled: num,
          }),
        )
        .catch({}),
      events: z
        .array(
          z.object({
            type: z.string().catch(''),
            timestamp: num,
            killerId: num,
            victimId: num,
            assistingParticipantIds: z.array(z.number()).catch([]),
          }),
        )
        .catch([]),
    }),
  ),
})
const gameSchema = z.object({
  participants: z.array(z.object({ participantId: z.number(), teamId: z.number() })),
  participantIdentities: z.array(
    z.object({
      participantId: z.number(),
      player: z.object({ puuid: z.string().catch('') }).catch({ puuid: '' }),
    }),
  ),
})

/** @param {number[]} values */
const average = (values) => values.reduce((a, b) => a + b, 0) / values.length

/**
 * @param {unknown} rawTimeline  `/lol-match-history/v1/game-timelines/{gameId}`
 * @param {unknown} rawGame  `/lol-match-history/v1/games/{gameId}` (who is on which team)
 * @param {string} myPuuid
 * @returns {PostGameTimeline | null}  Null when the data cannot be used (no frames, you not in it).
 */
export function buildTimeline(rawTimeline, rawGame, myPuuid) {
  const tl = timelineSchema.safeParse(rawTimeline)
  const game = gameSchema.safeParse(rawGame)
  if (!tl.success || !game.success || tl.data.frames.length < 2) return null
  const meId = game.data.participantIdentities.find(
    (i) => i.player.puuid && i.player.puuid === myPuuid,
  )?.participantId
  const myTeam = game.data.participants.find((p) => p.participantId === meId)?.teamId
  if (meId === undefined || myTeam === undefined) return null
  const teamIds = game.data.participants
    .filter((p) => p.teamId === myTeam)
    .map((p) => p.participantId)
  const enemyIds = game.data.participants
    .filter((p) => p.teamId !== myTeam)
    .map((p) => p.participantId)

  // Kills, deaths and assists add up from the kill events up to each point.
  const events = tl.data.frames
    .flatMap((f) => f.events)
    .filter((e) => e.type === 'CHAMPION_KILL')
    .sort((a, b) => a.timestamp - b.timestamp)
  /** @param {number} id @param {'kills' | 'deaths' | 'assists'} kind @param {number} at */
  const countEvents = (id, kind, at) =>
    events.filter(
      (e) =>
        e.timestamp <= at &&
        (kind === 'kills'
          ? e.killerId === id
          : kind === 'deaths'
            ? e.victimId === id
            : e.assistingParticipantIds.includes(id)),
    ).length
  /** @param {number} id @param {(typeof TIMELINE_METRICS)[number]} metric @param {(typeof tl.data.frames)[number]} frame */
  function value(id, metric, frame) {
    const f = frame.participantFrames[String(id)]
    switch (metric) {
      case 'gold':
        return f?.totalGold ?? 0
      case 'xp':
        return f?.xp ?? 0
      case 'level':
        return f?.level ?? 0
      case 'cs':
        return (f?.minionsKilled ?? 0) + (f?.jungleMinionsKilled ?? 0)
      default:
        return countEvents(id, metric, frame.timestamp)
    }
  }

  const frames = tl.data.frames
  const metrics = /** @type {PostGameTimeline['metrics']} */ ({})
  for (const metric of TIMELINE_METRICS) {
    /** @param {number[]} ids */
    const line = (ids) => frames.map((frame) => average(ids.map((id) => value(id, metric, frame))))
    metrics[metric] = {
      me: line([meId]),
      team: teamIds.length > 1 ? line(teamIds) : null,
      enemy: enemyIds.length > 0 ? line(enemyIds) : null,
    }
  }
  return { times: frames.map((f) => Math.round(f.timestamp / 1000)), metrics }
}
