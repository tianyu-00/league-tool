/** Helpers for the post-game page. */

const MODES = /** @type {Record<string, string>} */ ({
  KIWI: 'ARAM: Mayhem',
  ARAM: 'ARAM',
  CLASSIC: "Summoner's Rift",
  CHERRY: 'Arena',
  URF: 'URF',
})

/**
 * A readable name for the game's mode and type, e.g. `Custom · ARAM: Mayhem`.
 *
 * @param {{ mode: string, gameType: string }} game
 */
export function modeLabel({ mode, gameType }) {
  const name =
    MODES[mode] ?? (mode ? mode.charAt(0) + mode.slice(1).toLowerCase().replace(/_/g, ' ') : '')
  const custom = gameType === 'CUSTOM_GAME'
  return [custom ? 'Custom' : null, name || null].filter(Boolean).join(' · ') || 'Game'
}

/**
 * How much of the team's total this is, as a whole percent; null when the team did none of it.
 *
 * @param {number} part
 * @param {number} whole
 */
export const shareOf = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : null)

/**
 * Per-minute rate, one decimal; null for a game too short to say.
 *
 * @param {number} total
 * @param {number} seconds
 */
export const perMinute = (total, seconds) => (seconds >= 60 ? total / (seconds / 60) : null)
