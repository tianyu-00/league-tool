import { createArammayhemClient } from './arammayhem.js'
import { createHttp } from './http.js'
import { createOpggClient } from './opgg.js'

export { createAugmentMatcher, mapCombos, mapCommunityCombos } from './combos.js'
export { StatsError } from './errors.js'

/**
 * Third-party stats for ARAM: Mayhem: OP.GG (builds, augments, champion tiers) and arammayhem.com
 * (curated combos). One shared cache and rate limiter; see docs/stats-sources.md.
 *
 * @param {Parameters<typeof createHttp>[0]} [options]
 */
export function createStatsClient(options) {
  const http = createHttp(options)
  return {
    opgg: createOpggClient({ http }),
    arammayhem: createArammayhemClient({ http }),
    clearCache: () => http.clearCache(),
  }
}

/** @typedef {ReturnType<typeof createStatsClient>} StatsClient */
