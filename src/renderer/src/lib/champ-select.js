/**
 * What the champ select page works out from players' recent games (their last 20, from match
 * history): the record in the same mode, the last few games, and who tends to play together.
 *
 * @typedef {import('@/components/GameRow.types.js').Game} Game
 */
import { isRemake, playerIn, teamOf } from './stats.js'

const MAYHEM = [2400, 3270, 2410]
const RIFT = [400, 420, 430, 440, 490, 3100]

/**
 * Queues that count as the same mode: the Mayhem queues together (matchmade, custom, peak) and the
 * Summoner's Rift ones together (a custom game has a queue of its own). Anything else is its own.
 *
 * @param {number} queueId
 */
export function modeOf(queueId) {
  if (MAYHEM.includes(queueId)) return 'mayhem'
  if (RIFT.includes(queueId)) return 'rift'
  return String(queueId)
}

/**
 * The player's results in the games of one mode.
 *
 * @param {Game[]} games
 * @param {string} puuid
 * @param {number | null} queueId  The current champion select's queue; null = no mode known.
 * @returns {{ games: number, wins: number } | null}  Null when the mode is unknown.
 */
export function modeRecord(games, puuid, queueId) {
  if (queueId === null) return null
  const mode = modeOf(queueId)
  let played = 0
  let wins = 0
  for (const game of games) {
    const me = playerIn(game, puuid)
    if (!me || isRemake(game) || modeOf(game.queueId) !== mode) continue
    played++
    if (me.win) wins++
  }
  return { games: played, wins }
}

/**
 * The newest games, one line each.
 *
 * @param {Game[]} games  Newest first.
 * @param {string} puuid
 * @param {number} [count]
 */
export function lastGames(games, puuid, count = 3) {
  const lines = []
  for (const game of games) {
    const me = playerIn(game, puuid)
    if (!me) continue
    lines.push({
      matchId: game.matchId,
      queueId: game.queueId,
      endedAt: game.endedAt,
      remake: isRemake(game),
      participant: me,
      championId: me.championId,
      win: me.win,
      kills: me.kills,
      deaths: me.deaths,
      assists: me.assists,
    })
    if (lines.length === count) break
  }
  return lines
}

/**
 * @typedef {{ group: number, size: number, together: number, partners: { puuid: string, games: number }[] }} Together
 */

/**
 * In how many of their recent games two players must have been on the same team, when the caller
 * does not say (the player's own setting is passed in by the app).
 */
export const TOGETHER_MIN_GAMES = 2

/**
 * Groups of players on one team who were on the same team in at least `minGames` of their recent
 * games. The client does not say who queued together, so this is a guess from the
 * games they share ("often play together"), not proof of a party.
 *
 * @param {{ puuid: string, games: Game[] }[]} players  One champion select team, with their games.
 * @param {number} [minGames]  How many shared games make two players "often together".
 * @returns {Map<string, { group: number, size: number, together: number, partners: { puuid: string, games: number }[] }>}
 *   By puuid; only the players in a group. `partners` are the players they shared a team with often
 *   enough (at least `minGames`), most games first; `together` is the most of those.
 */
export function togetherGroups(players, minGames = TOGETHER_MIN_GAMES) {
  /** @type {Map<string, number>} */
  const shared = new Map()
  const key = (/** @type {string} */ a, /** @type {string} */ b) =>
    a < b ? `${a}|${b}` : `${b}|${a}`
  for (const { puuid, games } of players) {
    // Each pair's count seen from this player's own games; the same game is in both histories,
    // so the larger of the two views is used, not the sum.
    /** @type {Map<string, number>} */
    const mine = new Map()
    for (const game of games) {
      const me = playerIn(game, puuid)
      if (!me || isRemake(game)) continue
      const side = new Set(teamOf(game, me).map((p) => p.puuid))
      for (const other of players) {
        if (other.puuid !== puuid && side.has(other.puuid)) {
          mine.set(other.puuid, (mine.get(other.puuid) ?? 0) + 1)
        }
      }
    }
    for (const [other, count] of mine) {
      const k = key(puuid, other)
      shared.set(k, Math.max(shared.get(k) ?? 0, count))
    }
  }

  // Players linked by enough shared games form a group (a duo, a trio ...).
  /** @type {Map<string, string>} */
  const parent = new Map(players.map((p) => [p.puuid, p.puuid]))
  const find = (/** @type {string} */ x) => {
    while (parent.get(x) !== x) x = /** @type {string} */ (parent.get(x))
    return x
  }
  for (const [k, count] of shared) {
    if (count < minGames) continue
    const [a, b] = k.split('|')
    parent.set(find(a), find(b))
  }
  /** @type {Map<string, string[]>} */
  const groups = new Map()
  for (const p of players)
    groups.set(find(p.puuid), [...(groups.get(find(p.puuid)) ?? []), p.puuid])

  const result = new Map()
  let number = 0
  for (const members of groups.values()) {
    if (members.length < 2) continue
    for (const puuid of members) {
      // Who this player is linked to, and by how many games (a chain: two of them may never have
      // played together, both linked to a third).
      const partners = members
        .filter((m) => m !== puuid)
        .map((m) => ({ puuid: m, games: shared.get(key(puuid, m)) ?? 0 }))
        .filter((m) => m.games >= minGames)
        .sort((a, b) => b.games - a.games)
      result.set(puuid, {
        group: number,
        size: members.length,
        together: partners[0]?.games ?? 0,
        partners,
      })
    }
    number++
  }
  return result
}

/**
 * Which colour a team's first group gets, from who is on the team: a number that looks random but
 * is the same every time for the same players (so it does not change while you look at the match)
 * and differs from match to match. The next group takes the next colour, so groups in one team
 * never share a colour (until there are more groups than colours).
 *
 * @param {string[]} puuids  The team's players.
 * @param {number} palette  How many colours there are.
 */
export function groupColourStart(puuids, palette) {
  let hash = 2166136261
  for (const char of [...puuids].sort().join('|')) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0
  }
  return hash % palette
}
