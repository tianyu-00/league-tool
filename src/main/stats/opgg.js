import { StatsError } from './errors.js'
import {
  arenaChampionSchema,
  arenaTiersSchema,
  augmentsResponseSchema,
  buildResponseSchema,
  tiersResponseSchema,
} from './schemas.js'

const BASE = 'https://lol-api-champion.op.gg'
// OP.GG refreshes daily at most; an app session rarely needs a newer answer.
const TTL_MS = 6 * 60 * 60_000

const REGION = /^[A-Za-z0-9]{2,8}$/
const TIER = /^[a-z_]{2,20}$/
const MODES = ['aram', 'ranked', 'urf']
const RIFT_POSITION = /^(top|jungle|mid|adc|support)$/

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
 * cached, rate limited and validated. Credited in the README.
 *
 * @param {{ http: import('./http.js').StatsHttp }} deps
 */
export function createOpggClient({ http }) {
  return {
    /**
     * A champion's build in a mode: items, summoner spells, skill order and runes. ARAM is the
     * default (Mayhem has no build data of its own, so it uses this); `ranked` is Summoner's Rift
     * and needs a role. At Emerald+ by default to keep the sample to better players.
     *
     * @param {number} championId
     * @param {{ region?: string, tier?: string, mode?: 'aram' | 'ranked' | 'urf', position?: string | null }} [options]
     *   region: `global`, `EUW`, `KR`, …; tier: `all`, `platinum_plus`, `emerald_plus`, …;
     *   position: `top`, `jungle`, `mid`, `adc` or `support`, for `ranked` only.
     * @returns {Promise<import('./types.js').ChampionBuild>}
     */
    getBuild(
      championId,
      { region = 'global', tier = 'emerald_plus', mode = 'aram', position = null } = {},
    ) {
      const id = checkChampion(championId)
      if (!REGION.test(region) || !TIER.test(tier)) {
        throw new StatsError('Invalid build filter', { code: 'INVALID_INPUT' })
      }
      if (
        !MODES.includes(mode) ||
        (mode === 'ranked' ? !RIFT_POSITION.test(position ?? '') : false)
      ) {
        throw new StatsError('Invalid build mode or position', { code: 'INVALID_INPUT' })
      }
      // The route always has a role part: none for the modes without roles.
      const role = mode === 'ranked' ? position : 'none'
      return http.getJson(
        `${BASE}/api/${region}/champions/${mode}/${id}/${role}?tier=${tier}`,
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
     * A champion in Arena: placements, build, augments by pick rate and teammates that fit.
     *
     * @param {number} championId
     * @returns {Promise<import('./types.js').ArenaChampion>}
     */
    getArenaChampion(championId) {
      const id = checkChampion(championId)
      return http.getJson(`${BASE}/api/global/champions/arena/${id}`, arenaChampionSchema, TTL_MS)
    },

    /**
     * The Arena champion tier list, best first.
     *
     * @returns {Promise<import('./types.js').ChampionTier[]>}
     */
    getArenaTiers() {
      return http.getJson(`${BASE}/api/global/champions/arena`, arenaTiersSchema, TTL_MS)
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
