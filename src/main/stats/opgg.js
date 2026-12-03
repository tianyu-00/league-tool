import { StatsError } from './errors.js'
import { augmentsResponseSchema, buildResponseSchema, tiersResponseSchema } from './schemas.js'

const BASE = 'https://lol-api-champion.op.gg'
// OP.GG refreshes daily at most; an app session rarely needs a newer answer.
const TTL_MS = 6 * 60 * 60_000

const REGION = /^[A-Za-z0-9]{2,8}$/
const TIER = /^[a-z_]{2,20}$/

/** @param {unknown} championId */
function checkChampion(championId) {
  if (
    !Number.isInteger(championId) ||
    /** @type {number} */ (championId) < 1 ||
    /** @type {number} */ (championId) > 100_000
  ) {
    throw new StatsError('Invalid champion id', { code: 'INVALID_INPUT' })
  }
  return /** @type {number} */ (championId)
}

/**
 * OP.GG's backend (`lol-api-champion.op.gg`): no key and no published terms, so every call is
 * cached, rate limited and validated. Credit "Data: OP.GG" wherever it shows.
 *
 * @param {{ http: import('./http.js').StatsHttp }} deps
 */
export function createOpggClient({ http }) {
  return {
    /**
     * A champion's build. Mayhem has no build data, so this is normal ARAM; at Emerald+ by default
     * to keep the sample to better players. Runes are not returned.
     *
     * @param {number} championId
     * @param {{ region?: string, tier?: string }} [options]  region: `global`, `EUW`, `KR`, …;
     *   tier: `all`, `platinum_plus`, `emerald_plus`, …
     * @returns {Promise<import('./types.js').ChampionBuild>}
     */
    getBuild(championId, { region = 'global', tier = 'emerald_plus' } = {}) {
      const id = checkChampion(championId)
      if (!REGION.test(region) || !TIER.test(tier)) {
        throw new StatsError('Invalid build filter', { code: 'INVALID_INPUT' })
      }
      return http.getJson(
        `${BASE}/api/${region}/champions/aram/${id}/none?tier=${tier}`,
        buildResponseSchema,
        TTL_MS,
      )
    },

    /**
     * How every Mayhem augment does on a champion, best first (client augment ids).
     *
     * @param {number} championId
     * @returns {Promise<import('./types.js').AugmentStat[]>}
     */
    getAugments(championId) {
      const id = checkChampion(championId)
      return http.getJson(
        `${BASE}/api/contents/stats/champions/${id}/aram-augments`,
        augmentsResponseSchema,
        TTL_MS,
      )
    },

    /**
     * The Mayhem champion tier list, best first.
     *
     * @returns {Promise<import('./types.js').ChampionTier[]>}
     */
    getChampionTiers() {
      return http.getJson(
        `${BASE}/api/contents/tiers?type=aram_mayhem`,
        tiersResponseSchema,
        TTL_MS,
      )
    },
  }
}
