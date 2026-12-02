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
 */

const SUMMONER_URI = '/lol-summoner/v1/current-summoner'
const PHASE_URI = '/lol-gameflow/v1/gameflow-phase'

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
 * Keeps a ClientState snapshot current: loads summoner and phase when the client connects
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
  let state = { status: connection.getStatus(), summoner: null, phase: null }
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
    ])
  }

  connection.onStatusChange((status) => {
    if (status === 'connected') {
      session++
      set({ status })
      loadAll()
    } else {
      if (state.status === 'connected') session++
      set({ status, summoner: null, phase: null })
    }
  })

  connection.onEvent(({ uri, eventType, data }) => {
    if (state.status !== 'connected') return
    if (uri === SUMMONER_URI) {
      set({ summoner: eventType === 'Delete' ? null : parseSummoner(data) })
    } else if (uri === PHASE_URI) {
      set({ phase: eventType === 'Delete' ? null : parsePhase(data) })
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
