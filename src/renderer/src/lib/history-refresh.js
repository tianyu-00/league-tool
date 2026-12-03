/** Keeping the player's own match history current when a game ends. */

const IN_GAME = new Set(['InProgress', 'Reconnect'])

/**
 * Whether the client just left a game (in the game, then not): the finished game is about to
 * show in the history, so the list should be asked again.
 *
 * @param {string | null} previous  The client's gameflow phase before.
 * @param {string | null} next  The phase now.
 */
export const gameEnded = (previous, next) =>
  previous !== null && IN_GAME.has(previous) && !IN_GAME.has(next ?? '')

/**
 * The games of a fresh first page that the list does not have yet, put in front of it; the rest of
 * the list (older pages already loaded) stays as it is.
 *
 * @template {{ matchId: string }} G
 * @param {G[]} current
 * @param {G[]} fetched  Newest first.
 * @returns {{ games: G[], added: number }}
 */
export function withNewGames(current, fetched) {
  const known = new Set(current.map((game) => game.matchId))
  const fresh = fetched.filter((game) => !known.has(game.matchId))
  return { games: fresh.length ? [...fresh, ...current] : current, added: fresh.length }
}

/** Waits between asking again after a game, as the new game can take a while to be listed. */
export const REFRESH_DELAYS_MS = [4000, 6000, 8000, 10000, 15000, 15000, 20000]
