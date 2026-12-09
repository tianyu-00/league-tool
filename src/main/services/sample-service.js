/** @typedef {import('./post-game-service.js').PostGameService} PostGameService */
/** @typedef {import('./match-roster-service.js').MatchRosterService} MatchRosterService */

/**
 * Debug mode's sample game: fills Champion info, Current match and Post-game with the last game
 * the client has in its match history, so those pages can be looked at (and tested) without
 * playing. Read-only: only reads the client's history, nothing is sent or changed.
 *
 * @param {{
 *   debugLog: { isOn: () => boolean },
 *   postGame: Pick<PostGameService, 'loadLast'>,
 *   matchRoster: Pick<MatchRosterService, 'loadSample'>,
 * }} deps
 */
export function createSampleService({ debugLog, postGame, matchRoster }) {
  return {
    /** @returns {Promise<{ ok: true } | { ok: false, error: string }>} */
    async load() {
      if (!debugLog.isOn()) return { ok: false, error: 'Switch debug mode on first.' }
      const summary = await postGame.loadLast()
      if (!summary) {
        return { ok: false, error: 'No finished game found. Is the League client open?' }
      }
      matchRoster.loadSample(summary)
      return { ok: true }
    },
  }
}
