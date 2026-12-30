import { z } from 'zod'

const VERSIONS_URL = 'https://ddragon.leagueoflegends.com/api/versions.json'
const itemsUrl = (/** @type {string} */ version) =>
  `https://ddragon.leagueoflegends.com/cdn/${version}/data/en_US/item.json`

const versionsSchema = z.array(z.string()).min(1)
const itemsSchema = z.object({
  data: z.record(z.string(), z.object({ maps: z.record(z.string(), z.boolean()).catch({}) })),
})

/**
 * Which maps each item can be bought on, from Riot's public static data (Data Dragon). The
 * League client's own item list has no map information, so the advice would otherwise suggest items
 * that are not in the game mode (Guardian Angel in ARAM: Mayhem, for example). The answer is kept
 * for the run; when the data cannot be had the result is null and nothing is filtered.
 *
 * @param {{ fetchImpl?: typeof fetch }} [deps]
 * @returns {() => Promise<Map<number, Set<number>> | null>}  Item id -> the map ids it is sold on.
 */
export function createItemMaps({ fetchImpl = fetch } = {}) {
  /** @type {Map<number, Set<number>> | null} */
  let cached = null
  /** @type {Promise<Map<number, Set<number>> | null> | null} */
  let pending = null

  async function load() {
    try {
      const versions = versionsSchema.parse(await (await fetchImpl(VERSIONS_URL)).json())
      const response = await fetchImpl(itemsUrl(versions[0]))
      if (!response.ok) return null
      const { data } = itemsSchema.parse(await response.json())
      return new Map(
        Object.entries(data).map(([id, item]) => [
          Number(id),
          new Set(
            Object.entries(item.maps)
              .filter(([, on]) => on)
              .map(([map]) => Number(map)),
          ),
        ]),
      )
    } catch {
      return null
    }
  }

  return async function itemMaps() {
    if (cached) return cached
    pending ??= load().finally(() => (pending = null))
    cached = await pending
    return cached
  }
}
