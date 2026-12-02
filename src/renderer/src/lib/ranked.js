/**
 * @typedef {Object} QueueRank
 * @property {string | null} tier
 * @property {string | null} division
 * @property {number} leaguePoints
 * @property {number} wins
 * @property {number} losses
 * @property {number | null} placementsLeft
 */

// Full class names so Tailwind finds them in the source.
const TIER_CLASSES = {
  IRON: 'text-tier-iron',
  BRONZE: 'text-tier-bronze',
  SILVER: 'text-tier-silver',
  GOLD: 'text-tier-gold',
  PLATINUM: 'text-tier-platinum',
  EMERALD: 'text-tier-emerald',
  DIAMOND: 'text-tier-diamond',
  MASTER: 'text-tier-master',
  GRANDMASTER: 'text-tier-grandmaster',
  CHALLENGER: 'text-tier-challenger',
}

/** @param {string} tier e.g. `GRANDMASTER` -> `Grandmaster` */
const titleCase = (tier) => tier.charAt(0) + tier.slice(1).toLowerCase()

/**
 * @param {string | null} tier
 * @param {string | null} division
 * @returns {string | null} e.g. `Gold II`, `Master`; null when unranked.
 */
export function rankLabel(tier, division) {
  if (!tier) return null
  return division ? `${titleCase(tier)} ${division}` : titleCase(tier)
}

/** @param {string | null} tier */
export function tierClass(tier) {
  return (tier && TIER_CLASSES[tier]) || 'text-fg'
}

/**
 * @param {QueueRank} rank
 * @returns {string | null} e.g. `12W 10L · 55%`; null without games.
 */
export function recordLabel({ wins, losses }) {
  const games = wins + losses
  if (games === 0) return null
  return `${wins}W ${losses}L · ${Math.round((wins / games) * 100)}%`
}
