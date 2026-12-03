import { randomUUID } from 'node:crypto'
import { APP_NAME } from '@shared/app-info.js'

/** @typedef {import('./game-data-service.js').GameDataService} GameDataService */
/** @typedef {import('../stats/index.js').StatsClient} StatsClient */
/** @typedef {import('../stats/types.js').ChampionBuild} ChampionBuild */
/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */

/**
 * @typedef {Object} ItemSet  An item set as the client stores it; only the fields this app writes
 *   are listed, the player's own sets are passed through untouched.
 * @property {string} uid
 * @property {string} title
 * @property {number[]} associatedChampions
 * @property {number[]} associatedMaps
 * @property {{ type: string, items: { id: string, count: number }[] }[]} blocks
 *
 * @template T
 * @typedef {({ ok: true } & T) | { ok: false, error: { code: string, message: string } }} Result
 */

const SUMMONER_URI = '/lol-summoner/v1/current-summoner'
const HOWLING_ABYSS = 12
const LAST_ITEMS_SHOWN = 5
/** The sets this app wrote start with this; every other set belongs to the player. */
export const SET_PREFIX = `${APP_NAME} - `

const fail = (/** @type {string} */ code, /** @type {string} */ message) => ({
  ok: /** @type {const} */ (false),
  error: { code, message },
})

/**
 * The client's item set for a build: starting items, core items, boots and the most picked last
 * items, each the most played option.
 *
 * @param {ChampionBuild} build
 * @param {{ championId: number, championName: string }} champion
 * @returns {ItemSet}
 */
export function buildItemSet(build, { championId, championName }) {
  const block = (/** @type {string} */ type, /** @type {number[]} */ ids) => ({
    type,
    items: ids.map((id) => ({ id: String(id), count: 1 })),
  })
  const blocks = [
    block('Starting items', build.starterItems[0]?.ids ?? []),
    block('Core items', build.coreItems[0]?.ids ?? []),
    block('Boots', build.boots[0]?.ids ?? []),
    block(
      'Last items',
      build.lastItems.slice(0, LAST_ITEMS_SHOWN).flatMap((option) => option.ids.slice(0, 1)),
    ),
  ].filter((b) => b.items.length > 0)
  return {
    uid: randomUUID(),
    title: `${SET_PREFIX}${championName}`,
    mode: 'any',
    map: 'any',
    type: 'custom',
    sortrank: 0,
    startedFrom: 'blank',
    associatedChampions: [championId],
    associatedMaps: [HOWLING_ABYSS],
    blocks,
    preferredItemSlots: [],
  }
}

/**
 * Puts the new set in the player's list: this app's earlier set goes, everything else stays as it
 * was. The client replaces the whole list on a write, so a mistake here would delete their sets.
 *
 * @param {unknown[]} existing
 * @param {ItemSet} set
 */
export function replaceOwnSet(existing, set) {
  const isOurs = (/** @type {any} */ s) =>
    typeof s?.title === 'string' && s.title.startsWith(SET_PREFIX)
  return [...existing.filter((s) => !isOurs(s)), set]
}

/**
 * Imports a champion's build into the League client as an item set, on request or (when the player
 * turned the setting on) when their champion is set in an ARAM: Mayhem champion select. One set
 * of this app's exists at a time and is replaced on each import.
 *
 * @param {{
 *   lcu: Pick<LcuClient, 'get' | 'put'>,
 *   gameData: Pick<GameDataService, 'names'>,
 *   stats: Pick<StatsClient, 'opgg'>,
 * }} deps
 */
export function createItemSetService({ lcu, gameData, stats }) {
  // The client replaces the whole list, so two imports must not read and write at the same time.
  /** @type {Promise<unknown>} */
  let queue = Promise.resolve()

  /** @param {number} championId @returns {Promise<Result<{ title: string }>>} */
  async function run(championId) {
    let build
    try {
      build = await stats.opgg.getBuild(championId)
    } catch {
      return fail('UNAVAILABLE', 'Could not load the build from the stats site.')
    }
    try {
      const summoner = await lcu.get(SUMMONER_URI)
      const summonerId = summoner?.summonerId
      if (!Number.isInteger(summonerId)) {
        return fail('NOT_CONNECTED', 'The League client is not ready.')
      }
      const uri = `/lol-item-sets/v1/item-sets/${summonerId}/sets`
      const current = await lcu.get(uri)
      // An answer without a list is not "no sets": writing then could delete the player's own.
      if (!current || !Array.isArray(current.itemSets)) {
        return fail('FAILED', 'Could not read your item sets, so none were changed.')
      }
      const names = await gameData.names('champion')
      const set = buildItemSet(build, {
        championId,
        championName: names[championId] ?? String(championId),
      })
      if (set.blocks.length === 0) return fail('UNAVAILABLE', 'The build has no items.')
      await lcu.put(uri, { ...current, itemSets: replaceOwnSet(current.itemSets, set) })
      return { ok: true, title: set.title }
    } catch {
      return fail('FAILED', 'The League client did not accept the item set.')
    }
  }

  return {
    /**
     * @param {unknown} championId
     * @returns {Promise<Result<{ title: string }>>}
     */
    importItemSet(championId) {
      if (!Number.isInteger(championId) || /** @type {number} */ (championId) < 1) {
        return Promise.resolve(fail('INVALID_INPUT', 'Invalid champion.'))
      }
      const result = queue.then(() => run(/** @type {number} */ (championId)))
      queue = result.catch(() => {})
      return result
    },
  }
}

/** @typedef {ReturnType<typeof createItemSetService>} ItemSetService */
