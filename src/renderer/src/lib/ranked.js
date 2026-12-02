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

// Bundled tier emblems (see assets/ranked/README.md), keyed by tier, e.g. GOLD -> url.
const EMBLEMS = Object.fromEntries(
  Object.entries(
    import.meta.glob('../assets/ranked/emblem-*.png', { eager: true, import: 'default' }),
  ).map(([path, url]) => [path.match(/emblem-(\w+)\.png$/)[1].toUpperCase(), url]),
)

/**
 * @param {string | null} tier
 * @returns {string | null} Image URL of the tier's emblem, or null (unranked / unknown tier).
 */
export function emblemUrl(tier) {
  return (tier && EMBLEMS[tier]) || null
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
 * @returns {string | null} e.g. `12W 10L · 55%`; `25 wins` when no losses are reported; null
 *   without games.
 */
export function recordLabel({ wins, losses }) {
  const games = wins + losses
  if (games === 0) return null
  // For other players below Master the client reports wins but 0 losses (docs/lcu.md), so a
  // win rate would be wrong. Show the wins only.
  if (losses === 0) return `${wins} ${wins === 1 ? 'win' : 'wins'}`
  return `${wins}W ${losses}L · ${Math.round((wins / games) * 100)}%`
}
