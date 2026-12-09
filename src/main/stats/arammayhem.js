import { parseChampionPage } from './arammayhem-page.js'
import { StatsError } from './errors.js'
import {
  augmentIndexSchema,
  championIndexSchema,
  combosResponseSchema,
  itemIndexSchema,
} from './schemas.js'

// The dataset changes about every patch (two weeks); a few hours of reuse costs nothing.
const TTL_MS = 6 * 60 * 60_000
const PAGE_TTL_MS = 3 * 60 * 60_000
const DATA = 'https://arammayhem.com/data/v1/latest'

/**
 * arammayhem.com's open dataset (CC BY 4.0: credited in the README, which must keep the credit). Only the
 * curated combos are used; see docs/stats-sources.md.
 *
 * @param {{ http: import('./http.js').StatsHttp }} deps
 */
export function createArammayhemClient({ http }) {
  return {
    /** The site's champion page names by Riot champion key (`TahmKench` -> `tahm-kench`). */
    getChampionIndex() {
      return http.getJson(`${DATA}/champions.json`, championIndexSchema, TTL_MS)
    },

    /** Every augment with its site slug and names in the site's languages. */
    getAugmentIndex() {
      return http.getJson(`${DATA}/augments.json`, augmentIndexSchema, TTL_MS)
    },

    /** The site's item names mapped to the game's item ids. */
    getItemIndex() {
      return http.getJson(`${DATA}/items.json`, itemIndexSchema, TTL_MS)
    },

    /**
     * A champion's build page (not part of the open dataset: see arammayhem-page.js). Only when
     * the player asks for that champion; cached like the rest.
     *
     * @param {string} slug  The champion's page name from `getChampionIndex`.
     * @returns {Promise<import('./types.js').ArammayhemChampionPage>}
     */
    getChampionPage(slug) {
      if (!/^[a-z0-9-]{1,60}$/.test(slug)) {
        throw new StatsError('Invalid champion page', { code: 'INVALID_INPUT' })
      }
      return http.getPage(`https://arammayhem.com/build/${slug}/`, parseChampionPage, PAGE_TTL_MS)
    },

    /**
     * Every curated combo of the latest patch (about 650, 800 KB), augments still as site slugs.
     * Use `mapCombos` to match them to the client's ids.
     *
     * @returns {Promise<import('./types.js').ArammayhemCombo[]>}
     */
    getCombos() {
      return http.getJson(`${DATA}/combos.json`, combosResponseSchema, TTL_MS)
    },
  }
}
