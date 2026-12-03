import { SgpError } from '../sgp/errors.js'
import { PlayerError } from './player-service.js'
import { describeSgpError } from './sgp-service.js'

/** @typedef {import('./player-service.js').PlayerService} PlayerService */
/** @typedef {import('./sgp-service.js').SgpService} SgpService */
/** @typedef {import('./game-data-service.js').GameDataService} GameDataService */

/**
 * Every operation resolves to data the renderer can show; it never throws across IPC.
 *
 * @template T
 * @typedef {({ ok: true } & T) | { ok: false, error: { code: string, message: string } }} Result
 */

export const PAGE_SIZE_MAX = 20
const NAME_KINDS = new Set([
  'champion',
  'item',
  'summoner-spell',
  'rune',
  'rune-style',
  'augment',
  'queue',
])

/**
 * @param {unknown} error
 * @returns {{ ok: false, error: { code: string, message: string } }}
 */
export function toErrorResult(error) {
  if (error instanceof PlayerError) {
    return { ok: false, error: { code: error.code, message: error.message } }
  }
  if (error instanceof SgpError) {
    return { ok: false, error: { code: error.code, message: describeSgpError(error) } }
  }
  return { ok: false, error: { code: 'FAILED', message: 'Something went wrong.' } }
}

/**
 * Match history, player lookup and the names the UI needs, combined for the renderer. Inputs are
 * untrusted (they come over IPC) and are validated here or by the services below.
 *
 * @param {{
 *   players: Pick<PlayerService, 'lookupPlayer' | 'getPlayer' | 'getPlayerRanked'>,
 *   sgp: Pick<SgpService, 'getMatchHistory' | 'getOwnPuuid'>,
 *   gameData: Pick<GameDataService, 'names'>,
 * }} deps
 */
export function createMatchHistoryService({ players, sgp, gameData }) {
  return {
    /** @param {unknown} riotId */
    async lookupPlayer(riotId) {
      try {
        return { ok: true, player: await players.lookupPlayer(riotId) }
      } catch (error) {
        return toErrorResult(error)
      }
    },

    /**
     * A player by puuid; with no puuid, the logged-in player.
     *
     * @param {unknown} [puuid]
     */
    async getPlayer(puuid) {
      try {
        const target = puuid ?? sgp.getOwnPuuid()
        if (!target) return toErrorResult(new SgpError('Not logged in', { code: 'NO_TOKEN' }))
        return { ok: true, player: await players.getPlayer(target) }
      } catch (error) {
        return toErrorResult(error)
      }
    },

    /** @param {unknown} puuid */
    async getPlayerRanked(puuid) {
      try {
        return { ok: true, ranked: await players.getPlayerRanked(puuid) }
      } catch (error) {
        return toErrorResult(error)
      }
    },

    /**
     * @param {unknown} request  `{ puuid, start, count, queueId, fresh }`; count 1–20; queueId
     *   optional (null or missing = all queues); fresh optional (true = skip the cached page).
     */
    async getMatchHistory(request) {
      const {
        puuid,
        start = 0,
        count = 10,
        queueId = null,
        fresh = false,
      } = /** @type {any} */ (request ?? {})
      if (
        typeof puuid !== 'string' ||
        !Number.isInteger(start) ||
        start < 0 ||
        !Number.isInteger(count) ||
        count < 1 ||
        count > PAGE_SIZE_MAX ||
        (queueId !== null && !(Number.isInteger(queueId) && queueId > 0 && queueId < 100_000)) ||
        typeof fresh !== 'boolean'
      ) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'Invalid match history request.' },
        }
      }
      try {
        const page = await sgp.getMatchHistory(puuid, {
          start,
          count,
          ...(queueId !== null && { queueId }),
          ...(fresh && { fresh }),
        })
        // A short page means the end of the history.
        return { ok: true, games: page.games, hasMore: page.games.length === count }
      } catch (error) {
        return toErrorResult(error)
      }
    },

    /**
     * Names in the client's language for one kind of game data.
     *
     * @param {unknown} kind
     * @returns {Promise<Record<number, string>>}
     */
    async getNames(kind) {
      if (typeof kind !== 'string' || !NAME_KINDS.has(kind)) return {}
      return gameData.names(/** @type {any} */ (kind))
    },

    /**
     * Each augment's rarity (silver, gold, prismatic), for the border around its icon.
     *
     * @returns {Promise<Record<number, 'silver' | 'gold' | 'prismatic'>>}
     */
    getAugmentRarities() {
      return gameData.augmentRarities()
    },

    /**
     * Each champion's English key (`MissFortune`), by id, so champions can be found by it whatever
     * the client's language.
     *
     * @returns {Promise<Record<number, string>>}
     */
    async getChampionAliases() {
      const champions = await gameData.champions()
      return Object.fromEntries(champions.map(({ id, alias }) => [id, alias]))
    },
  }
}

/** @typedef {ReturnType<typeof createMatchHistoryService>} MatchHistoryService */
