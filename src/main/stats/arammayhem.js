import { combosResponseSchema } from './schemas.js'

// The dataset changes about every patch (two weeks); a few hours of reuse costs nothing.
const TTL_MS = 6 * 60 * 60_000

/**
 * arammayhem.com's open dataset (CC BY 4.0: credited in the README, which must keep the credit). Only the
 * curated combos are used; see docs/stats-sources.md.
 *
 * @param {{ http: import('./http.js').StatsHttp }} deps
 */
export function createArammayhemClient({ http }) {
  return {
    /**
     * Every curated combo of the latest patch (about 650, 800 KB), augments still as site slugs.
     * Use `mapCombos` to match them to the client's ids.
     *
     * @returns {Promise<import('./types.js').ArammayhemCombo[]>}
     */
    getCombos() {
      return http.getJson(
        'https://arammayhem.com/data/v1/latest/combos.json',
        combosResponseSchema,
        TTL_MS,
      )
    },
  }
}
