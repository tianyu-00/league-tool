import { EventEmitter } from 'node:events'
import { z } from 'zod'

/** @typedef {import('./connection-service.js').ConnectionService} ConnectionService */
/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */
/** @typedef {import('../lcu/connection.js').LcuConnectionState} LcuConnectionState */

/**
 * @typedef {Object} Summoner
 * @property {string} gameName
 * @property {string} tagLine
 * @property {string} puuid
 * @property {number} summonerLevel
 * @property {number} profileIconId
 */

/**
 * What the UI shows about the League client.
 *
 * @typedef {Object} ClientState
 * @property {LcuConnectionState} status
 * @property {Summoner | null} summoner  null until logged in / loaded.
 * @property {string | null} phase  LCU gameflow phase, e.g. `None`, `Lobby`, `ChampSelect`.
 * @property {Ranked | null} ranked  The player's own ranked standing; null until loaded.
 */

/**
 * @typedef {Object} QueueRank
 * @property {string | null} tier  e.g. `GOLD`; null when unranked.
 * @property {string | null} division  e.g. `II`; null when unranked or for apex tiers.
 * @property {number} leaguePoints
 * @property {number} wins
 * @property {number} losses
 * @property {number | null} placementsLeft  Placement games still to play; null when placed.
 */

/**
 * @typedef {Object} Ranked
 * @property {QueueRank | null} solo  Ranked Solo/Duo.
 * @property {QueueRank | null} flex  Ranked Flex.
 * @property {{ tier: string, division: string | null } | null} lastSeasonBest
 *   Best end-of-season rank last season, across queues.
 */

const SUMMONER_URI = '/lol-summoner/v1/current-summoner'
const PHASE_URI = '/lol-gameflow/v1/gameflow-phase'
const RANKED_URI = '/lol-ranked/v1/current-ranked-stats'

// The client uses '' / 'NONE' for "no tier" and 'NA' for "no division".
const tierOrNull = (value) =>
  typeof value === 'string' && value && value !== 'NONE' ? value : null
const divisionOrNull = (value) =>
  typeof value === 'string' && value && value !== 'NA' ? value : null

const queueRankSchema = z
  .object({
    tier: z.string().optional(),
    division: z.string().optional(),
    leaguePoints: z.number().optional(),
    wins: z.number().optional(),
    losses: z.number().optional(),
    isProvisional: z.boolean().optional(),
    provisionalGamesRemaining: z.number().optional(),
  })
  .transform(
    (raw) =>
      /** @type {QueueRank} */ ({
        tier: tierOrNull(raw.tier),
        division: tierOrNull(raw.tier) ? divisionOrNull(raw.division) : null,
        leaguePoints: raw.leaguePoints ?? 0,
        wins: raw.wins ?? 0,
        losses: raw.losses ?? 0,
        placementsLeft:
          raw.isProvisional && (raw.provisionalGamesRemaining ?? 0) > 0
            ? /** @type {number} */ (raw.provisionalGamesRemaining)
            : null,
      }),
  )

const rankedSchema = z.object({
  queueMap: z.record(z.string(), z.unknown()).optional(),
  highestPreviousSeasonEndTier: z.string().optional(),
  highestPreviousSeasonEndDivision: z.string().optional(),
})

/** @param {unknown} raw @returns {QueueRank | null} */
function parseQueueRank(raw) {
  const result = queueRankSchema.safeParse(raw)
  return result.success ? result.data : null
}

/**
 * Normalise LCU current-ranked-stats. Only Solo/Duo, Flex and last season's best are kept.
 *
 * @param {unknown} raw
 * @returns {Ranked | null}
 */
export function parseRanked(raw) {
  const result = rankedSchema.safeParse(raw)
  if (!result.success) return null
  const {
    queueMap = {},
    highestPreviousSeasonEndTier,
    highestPreviousSeasonEndDivision,
  } = result.data
  const lastTier = tierOrNull(highestPreviousSeasonEndTier)
  return {
    solo: parseQueueRank(queueMap.RANKED_SOLO_5x5),
    flex: parseQueueRank(queueMap.RANKED_FLEX_SR),
    lastSeasonBest: lastTier
      ? { tier: lastTier, division: divisionOrNull(highestPreviousSeasonEndDivision) }
      : null,
  }
}

const summonerSchema = z.object({
  gameName: z.string(),
  tagLine: z.string(),
  puuid: z.string(),
  summonerLevel: z.number(),
  profileIconId: z.number(),
})

/**
 * Normalise an LCU current-summoner object. Unknown fields are dropped.
 *
 * @param {unknown} raw
 * @returns {Summoner | null}
 */
export function parseSummoner(raw) {
  const result = summonerSchema.safeParse(raw)
  return result.success ? result.data : null
}

/** @param {unknown} raw @returns {string | null} */
function parsePhase(raw) {
  return typeof raw === 'string' && raw ? raw : null
}

/**
 * Keeps a ClientState snapshot current: loads summoner, phase and ranked stats when the client connects
 * (retrying while the client is still starting up or not logged in), follows websocket events,
 * and clears both on disconnect.
 *
 * @param {{
 *   connection: ConnectionService,
 *   lcu: Pick<LcuClient, 'get'>,
 *   retries?: number,
 *   retryDelayMs?: number,
 * }} deps
 */
export function createClientStateService({ connection, lcu, retries = 10, retryDelayMs = 1500 }) {
  const emitter = new EventEmitter()
  /** @type {ClientState} */
  let state = { status: connection.getStatus(), summoner: null, phase: null, ranked: null }
  // Bumped on every (dis)connect so results from an older session are dropped.
  let session = 0

  /** @param {Partial<ClientState>} patch */
  function set(patch) {
    const next = { ...state, ...patch }
    if (JSON.stringify(next) === JSON.stringify(state)) return
    state = next
    emitter.emit('change', state)
  }

  /**
   * GET with retries. Right after connecting, endpoints can 404 until the client has finished
   * starting or the user has logged in. Gives up quietly; events fill the value in later.
   *
   * @template T
   * @param {string} uri
   * @param {(raw: unknown) => T | null} parse
   * @param {number} forSession
   * @returns {Promise<T | null>}
   */
  async function load(uri, parse, forSession) {
    for (let attempt = 0; attempt <= retries; attempt++) {
      if (forSession !== session) return null
      try {
        const value = parse(await lcu.get(uri))
        if (value !== null) return value
      } catch {
        // Not ready yet, or not connected anymore (checked at the top of the loop).
      }
      if (attempt < retries) await new Promise((resolve) => setTimeout(resolve, retryDelayMs))
    }
    return null
  }

  async function loadAll() {
    const current = session
    await Promise.all([
      load(SUMMONER_URI, parseSummoner, current).then((summoner) => {
        // An event may have filled it in meanwhile; only fill gaps.
        if (current === session && summoner && !state.summoner) set({ summoner })
      }),
      load(PHASE_URI, parsePhase, current).then((phase) => {
        if (current === session && phase && !state.phase) set({ phase })
      }),
      load(RANKED_URI, parseRanked, current).then((ranked) => {
        if (current === session && ranked && !state.ranked) set({ ranked })
      }),
    ])
  }

  connection.onStatusChange((status) => {
    if (status === 'connected') {
      session++
      set({ status })
      loadAll()
    } else {
      if (state.status === 'connected') session++
      set({ status, summoner: null, phase: null, ranked: null })
    }
  })

  connection.onEvent(({ uri, eventType, data }) => {
    if (state.status !== 'connected') return
    if (uri === SUMMONER_URI) {
      set({ summoner: eventType === 'Delete' ? null : parseSummoner(data) })
    } else if (uri === PHASE_URI) {
      set({ phase: eventType === 'Delete' ? null : parsePhase(data) })
    } else if (uri === RANKED_URI) {
      set({ ranked: eventType === 'Delete' ? null : parseRanked(data) })
    }
  })

  return {
    /** @returns {ClientState} */
    get: () => state,
    /**
     * @param {(state: ClientState) => void} listener
     * @returns {() => void} unsubscribe
     */
    onChange(listener) {
      emitter.on('change', listener)
      return () => emitter.off('change', listener)
    },
  }
}

/** @typedef {ReturnType<typeof createClientStateService>} ClientStateService */
