/**
 * Statistics over loaded match history games, from one player's point of view.
 *
 * @typedef {import('@/components/GameRow.types.js').Game} Game
 * @typedef {import('@/components/GameRow.types.js').Participant} Participant
 */

/** Games shorter than this ended in a remake; they do not count for results or averages. */
export const REMAKE_SECONDS = 240

/** @param {Game} game */
export const isRemake = (game) => game.durationSec < REMAKE_SECONDS

/** @param {Game} game @param {string} puuid */
export const playerIn = (game, puuid) => game.participants.find((p) => p.puuid === puuid) ?? null

/**
 * The player's team in this game: same subteam in Arena, otherwise same side.
 *
 * @param {Game} game
 * @param {Participant} me
 */
export function teamOf(game, me) {
  return game.participants.filter((p) =>
    me.subteamId ? p.subteamId === me.subteamId : p.teamId === me.teamId,
  )
}

/**
 * Share of the team's kills the player took part in, and of the team's damage they dealt.
 *
 * @param {Game} game
 * @param {Participant} me
 * @returns {{ killParticipation: number | null, damageShare: number | null }}  0–1, null if the
 *   team had no kills / no damage.
 */
export function shares(game, me) {
  const team = teamOf(game, me)
  const kills = team.reduce((sum, p) => sum + p.kills, 0)
  const damage = team.reduce((sum, p) => sum + p.damageToChampions, 0)
  return {
    killParticipation: kills > 0 ? Math.min(1, (me.kills + me.assists) / kills) : null,
    damageShare: damage > 0 ? me.damageToChampions / damage : null,
  }
}

/** @param {number[]} values */
const average = (values) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null

/**
 * @param {Game[]} games  Newest first.
 * @param {string} puuid
 */
export function computeOverview(games, puuid) {
  const counted = []
  for (const game of games) {
    const me = playerIn(game, puuid)
    if (me && !isRemake(game)) counted.push({ game, me })
  }

  const wins = counted.filter(({ me }) => me.win).length
  const losses = counted.length - wins

  // Current streak: consecutive results from the newest game.
  let streak = null
  for (const { me } of counted) {
    const kind = me.win ? 'win' : 'loss'
    if (!streak) streak = { kind, count: 1 }
    else if (streak.kind === kind) streak.count++
    else break
  }

  const totals = counted.reduce(
    (t, { me }) => ({ k: t.k + me.kills, d: t.d + me.deaths, a: t.a + me.assists }),
    { k: 0, d: 0, a: 0 },
  )
  const kda =
    counted.length === 0 ? null : totals.d === 0 ? Infinity : (totals.k + totals.a) / totals.d

  const perGame = counted.map(({ game, me }) => ({ ...shares(game, me), game, me }))

  /** @type {Map<number, { championId: number, games: number, wins: number }>} */
  const champions = new Map()
  for (const { me } of counted) {
    const entry = champions.get(me.championId) ?? { championId: me.championId, games: 0, wins: 0 }
    entry.games++
    if (me.win) entry.wins++
    champions.set(me.championId, entry)
  }

  return {
    games: counted.length,
    wins,
    losses,
    winRate: counted.length ? wins / counted.length : null,
    streak,
    kda,
    killParticipation: average(perGame.map((g) => g.killParticipation).filter((v) => v !== null)),
    damageShare: average(perGame.map((g) => g.damageShare).filter((v) => v !== null)),
    csPerMinute: average(counted.map(({ game, me }) => me.cs / Math.max(1, game.durationSec / 60))),
    sides: {
      blue: counted.filter(({ me }) => !me.subteamId && me.teamId === 100).length,
      red: counted.filter(({ me }) => !me.subteamId && me.teamId === 200).length,
    },
    champions: [...champions.values()].sort((a, b) => b.games - a.games || b.wins - a.wins),
  }
}

/**
 * Players who appear in at least `minGames` of the loaded games, with or against the player.
 *
 * @param {Game[]} games
 * @param {string} puuid
 * @param {{ minGames?: number, limit?: number }} [options]
 */
export function recentPlayers(games, puuid, { minGames = 2, limit = 5 } = {}) {
  /** @type {Map<string, { puuid: string, gameName: string, tagLine: string, games: number, wins: number }>} */
  const teammates = new Map()
  /** @type {typeof teammates} */
  const opponents = new Map()

  for (const game of games) {
    const me = playerIn(game, puuid)
    if (!me || isRemake(game)) continue
    const team = new Set(teamOf(game, me).map((p) => p.puuid))
    for (const p of game.participants) {
      if (!p.puuid || p.puuid === puuid || !p.gameName) continue
      const map = team.has(p.puuid) ? teammates : opponents
      const entry = map.get(p.puuid) ?? {
        puuid: p.puuid,
        gameName: p.gameName,
        tagLine: p.tagLine,
        games: 0,
        wins: 0,
      }
      entry.games++
      if (me.win) entry.wins++ // the player's result in games with/against them
      map.set(p.puuid, entry)
    }
  }

  const top = (map) =>
    [...map.values()]
      .filter((e) => e.games >= minGames)
      .sort((a, b) => b.games - a.games || b.wins - a.wins)
      .slice(0, limit)
  return { teammates: top(teammates), opponents: top(opponents) }
}
