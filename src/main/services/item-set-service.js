import { randomUUID } from 'node:crypto'
import { parseBuildRequest } from '@shared/modes.js'
import { createChatNote, setupLine } from './chat-note.js'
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
/** What an import uses when it is not told: normal ARAM's build, on Howling Abyss. */
export const DEFAULT_TARGET = Object.freeze({
  opgg: /** @type {const} */ ('aram'),
  position: null,
  mapId: HOWLING_ABYSS,
  mayhem: true,
})
/** Arena's build, on Arena's map. */
const ARENA_TARGET = Object.freeze({
  opgg: /** @type {const} */ ('arena'),
  position: null,
  mapId: 30,
})
/** The sets this app wrote start with this; every other set belongs to the player. */
export const SET_PREFIX = `${APP_NAME} - `

const fail = (/** @type {string} */ code, /** @type {string} */ message) => ({
  ok: /** @type {const} */ (false),
  error: { code, message },
})

/** How many starting and core options get a block of their own. */
const OPTION_BLOCKS = 3

/**
 * The options to show: the most played first. With `diversify`, an option made of the same items
 * as one already taken (in another order) is skipped, so the blocks differ in what they buy.
 *
 * @param {import('../stats/types.js').BuildOption[]} options  Most played first.
 * @param {boolean} diversify
 * @returns {import('../stats/types.js').BuildOption[]}
 */
export function distinctOptions(options, diversify) {
  if (!diversify) return options
  const seen = new Set()
  return options.filter((option) => {
    const key = [...option.ids].sort((a, b) => a - b).join('-')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * The client's item set for a build: the most played starting and core options (a block each,
 * labelled with their pick rate), then every boot and every last item by pick rate.
 *
 * @param {ChampionBuild} build
 * @param {{ championId: number, championName: string, diversify?: boolean, mapId?: number, lastLabel?: string }} champion
 * @returns {ItemSet}
 */
export function buildItemSet(
  build,
  { championId, championName, diversify = false, mapId = HOWLING_ABYSS, lastLabel = 'Last items' },
) {
  const items = (/** @type {number[]} */ ids) => ids.map((id) => ({ id: String(id), count: 1 }))
  const percent = (/** @type {number} */ rate) => `${Math.round(rate * 100)}%`
  /** One block per option, numbered when there are several. */
  const perOption = (
    /** @type {string} */ type,
    /** @type {import('../stats/types.js').BuildOption[]} */ options,
  ) => {
    const top = distinctOptions(options, diversify).slice(0, OPTION_BLOCKS)
    return top.map((option, i) => ({
      type: `${type}${top.length > 1 ? ` ${i + 1}` : ''} · ${percent(option.pickRate)}`,
      items: items(option.ids),
    }))
  }
  /** Every single item, once each, most picked first. */
  const singles = (
    /** @type {string} */ type,
    /** @type {import('../stats/types.js').BuildOption[]} */ options,
  ) => {
    const ids = [...new Set(options.flatMap((option) => option.ids.slice(0, 1)))]
    return { type, items: items(ids) }
  }
  const blocks = [
    ...perOption('Starting items', build.starterItems),
    ...perOption('Core items', build.coreItems),
    singles('Boots', build.boots),
    singles(lastLabel, build.lastItems),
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
    associatedMaps: [mapId],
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
 *   lcu: Pick<LcuClient, 'get' | 'put' | 'post'>,
 *   gameData: Pick<GameDataService, 'names'>,
 *   stats: Pick<StatsClient, 'opgg'>,
 *   mayhemBuild?: (championId: number) => Promise<ChampionBuild>,
 *   arenaBuild?: (championId: number) => Promise<ChampionBuild>,
 *   settings: Pick<import('./settings-service.js').SettingsService, 'get'>,
 * }} deps
 */
export function createItemSetService({ lcu, gameData, stats, settings, mayhemBuild, arenaBuild }) {
  const note = createChatNote({ lcu, settings })

  // The client replaces the whole list, so two imports must not read and write at the same time.
  /** @type {Promise<unknown>} */
  let queue = Promise.resolve()

  /**
   * @param {number} championId
   * @param {ImportTarget} target
   * @param {boolean} announce  Say so in the champion select chat (when that is turned on).
   * @returns {Promise<Result<{ title: string }>>}
   */
  async function run(championId, target, announce) {
    let build
    try {
      // In ARAM: Mayhem the player may have chosen arammayhem.com as the data source.
      build =
        target.opgg === 'arena'
          ? await (
              arenaBuild ?? (async () => (await stats.opgg.getArenaChampion(championId)).build)
            )(championId)
          : target.mayhem && mayhemBuild && settings.get().championInfoSource === 'arammayhem'
            ? await mayhemBuild(championId)
            : await stats.opgg.getBuild(championId, {
                mode: target.opgg,
                position: target.position,
              })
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
        diversify: settings.get().itemSetDiversify,
        mapId: target.mapId,
        // Arena's top items are the prismatic ones.
        lastLabel: target.opgg === 'arena' ? 'Prismatic items' : undefined,
      })
      if (set.blocks.length === 0) return fail('UNAVAILABLE', 'The build has no items.')
      await lcu.put(uri, { ...current, itemSets: replaceOwnSet(current.itemSets, set) })
      if (announce) await note(setupLine(['items'], names[championId]))
      return { ok: true, title: set.title }
    } catch {
      return fail('FAILED', 'The League client did not accept the item set.')
    }
  }

  /**
   * @param {unknown} championId
   * @param {ImportTarget} [target]  The build data and the map; normal ARAM's by default.
   * @param {{ announce?: boolean }} [options]  announce: put a line in the champion select chat
   *   (when the player turned that on); false when the caller sends one line for several imports.
   * @returns {Promise<Result<{ title: string }>>}
   */
  function importItemSet(championId, target = DEFAULT_TARGET, { announce = true } = {}) {
    if (!Number.isInteger(championId) || /** @type {number} */ (championId) < 1) {
      return Promise.resolve(fail('INVALID_INPUT', 'Invalid champion.'))
    }
    const result = queue.then(() => run(/** @type {number} */ (championId), target, announce))
    queue = result.catch(() => {})
    return result
  }

  return {
    importItemSet,

    /**
     * The same for a mode the page chose (`aram`, `rift` with a role, `urf`): the build data of
     * that mode, and the set shows on that mode's map.
     *
     * @param {unknown} championId
     * @param {unknown} request  `{ mode, position? }`, validated here.
     * @returns {Promise<Result<{ title: string }>>}
     */
    importItemSetFor(championId, request) {
      const { mode, position } = /** @type {any} */ (request ?? {})
      if (mode === 'arena') return importItemSet(championId, ARENA_TARGET)
      const asked = parseBuildRequest(mode, position)
      // Summoner's Rift needs a role: the page always knows which one it is showing.
      if (!asked || (asked.mode.positional && !asked.position)) {
        return Promise.resolve(fail('INVALID_INPUT', 'Invalid request.'))
      }
      return importItemSet(championId, {
        opgg: asked.mode.opgg,
        position: asked.position,
        mapId: asked.mode.mapId,
      })
    },
  }
}

/**
 * Where a build comes from and where its item set shows.
 *
 * @typedef {{ opgg: 'aram' | 'ranked' | 'urf' | 'arena', position: string | null, mapId: number, mayhem?: boolean }} ImportTarget
 */

/** @typedef {ReturnType<typeof createItemSetService>} ItemSetService */
