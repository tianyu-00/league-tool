import { z } from 'zod'
import { LcuError } from '../lcu/client.js'
import { parseRanked } from './client-state-service.js'

/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */
/** @typedef {import('./client-state-service.js').Ranked} Ranked */

/**
 * A player as the UI needs them.
 *
 * @typedef {Object} Player
 * @property {string} puuid
 * @property {string} gameName  Official spelling from the client.
 * @property {string} tagLine
 * @property {number} level
 * @property {number} profileIconId
 */

/**
 * @typedef {'INVALID_RIOT_ID' | 'NOT_FOUND' | 'NOT_CONNECTED' | 'FAILED'} PlayerErrorCode
 */

export class PlayerError extends Error {
  /**
   * @param {PlayerErrorCode} code
   * @param {string} message  Plain language, shown in the UI.
   * @param {unknown} [cause]
   */
  constructor(code, message, cause) {
    super(message, { cause })
    this.name = 'PlayerError'
    this.code = code
  }
}

// Riot IDs: a name of up to 16 characters (any script, spaces allowed inside) and a tag of 2-5
// letters or digits. Kept slightly lenient; the client has the final say.
const NAME = /^[^#\p{C}]{1,16}$/u
const TAG = /^[\p{L}\p{N}]{2,5}$/u
const PUUID = /^[A-Za-z0-9_-]{1,128}$/

/** @param {unknown} puuid */
function checkPuuid(puuid) {
  if (typeof puuid !== 'string' || !PUUID.test(puuid)) {
    throw new PlayerError('NOT_FOUND', 'Unknown player.')
  }
}

/**
 * Split `Name#TAG` at the last `#`. Surrounding spaces are trimmed; spaces inside the name kept.
 *
 * @param {unknown} input
 * @returns {{ gameName: string, tagLine: string } | null}
 */
export function parseRiotId(input) {
  if (typeof input !== 'string') return null
  const text = input.trim()
  const at = text.lastIndexOf('#')
  if (at <= 0) return null
  const gameName = text.slice(0, at).trim()
  const tagLine = text.slice(at + 1).trim()
  if (!NAME.test(gameName) || !TAG.test(tagLine)) return null
  return { gameName, tagLine }
}

const summonerSchema = z
  .object({
    puuid: z.string().min(1),
    gameName: z.string(),
    tagLine: z.string(),
    summonerLevel: z.number(),
    profileIconId: z.number(),
  })
  .transform(
    (raw) =>
      /** @type {Player} */ ({
        puuid: raw.puuid,
        gameName: raw.gameName,
        tagLine: raw.tagLine,
        level: raw.summonerLevel,
        profileIconId: raw.profileIconId,
      }),
  )

/**
 * Looking up players through the League client (own region only).
 *
 * @param {{ lcu: Pick<LcuClient, 'get'> }} deps
 */
export function createPlayerService({ lcu }) {
  /**
   * GET from the LCU with LCU failures mapped to PlayerErrors.
   *
   * @param {string} path
   * @param {string} notFoundMessage
   * @returns {Promise<unknown>}
   */
  async function get(path, notFoundMessage) {
    try {
      return await lcu.get(path)
    } catch (error) {
      if (error instanceof LcuError && error.code === 'NOT_CONNECTED') {
        throw new PlayerError('NOT_CONNECTED', 'Start the League client to look up players.', error)
      }
      if (error instanceof LcuError && error.status === 404) {
        throw new PlayerError('NOT_FOUND', notFoundMessage, error)
      }
      throw new PlayerError('FAILED', 'The League client could not look up this player.', error)
    }
  }

  /**
   * @param {string} path
   * @param {string} notFoundMessage
   * @returns {Promise<Player>}
   */
  async function fetchPlayer(path, notFoundMessage) {
    const raw = await get(path, notFoundMessage)
    const parsed = summonerSchema.safeParse(raw)
    if (!parsed.success) {
      throw new PlayerError('FAILED', 'The League client returned an unexpected answer.')
    }
    return parsed.data
  }

  return {
    /**
     * @param {unknown} riotId  e.g. `Name#TAG` (untrusted, from the renderer).
     * @returns {Promise<Player>}
     * @throws {PlayerError}
     */
    async lookupPlayer(riotId) {
      const id = parseRiotId(riotId)
      if (!id) {
        throw new PlayerError('INVALID_RIOT_ID', 'Enter a Riot ID like Name#TAG.')
      }
      const name = encodeURIComponent(`${id.gameName}#${id.tagLine}`)
      return fetchPlayer(
        `/lol-summoner/v1/summoners?name=${name}`,
        `No player called ${id.gameName}#${id.tagLine} on this region.`,
      )
    },

    /**
     * @param {unknown} puuid  Untrusted, from the renderer.
     * @returns {Promise<Player>}
     * @throws {PlayerError}
     */
    async getPlayer(puuid) {
      checkPuuid(puuid)
      return fetchPlayer(`/lol-summoner/v2/summoners/puuid/${puuid}`, 'Unknown player.')
    },

    /**
     * A player's ranked standing (Solo/Duo, Flex, best finish last season), same shape as the
     * logged-in player's own.
     *
     * @param {unknown} puuid  Untrusted, from the renderer.
     * @returns {Promise<Ranked>}
     * @throws {PlayerError}
     */
    async getPlayerRanked(puuid) {
      checkPuuid(puuid)
      const raw = await get(`/lol-ranked/v1/ranked-stats/${puuid}`, 'Unknown player.')
      const ranked = parseRanked(raw)
      if (!ranked)
        throw new PlayerError('FAILED', 'The League client returned an unexpected answer.')
      return ranked
    },
  }
}

/** @typedef {ReturnType<typeof createPlayerService>} PlayerService */
