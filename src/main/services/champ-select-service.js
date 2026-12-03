import { EventEmitter } from 'node:events'
import { z } from 'zod'
import { LcuError } from '../lcu/client.js'

/** @typedef {import('./connection-service.js').ConnectionService} ConnectionService */
/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */

/**
 * What the app knows about the champion select the player is in.
 *
 * @typedef {Object} ChampSelectState
 * @property {boolean} active  In a champion select (not spectating one: see `championId`).
 * @property {number | null} queueId
 * @property {boolean} mayhem  An ARAM: Mayhem champion select (`MAYHEM_QUEUE_IDS`).
 * @property {number | null} championId  The player's champion right now (assigned, and changed
 *   by bench swaps and trades); null before one is assigned or for a spectator.
 * @property {string | null} phase  `timer.phase`, e.g. `BAN_PICK`, `FINALIZATION`.
 */

const SESSION_URI = '/lol-champ-select/v1/session'
const PHASE_URI = '/lol-gameflow/v1/gameflow-phase'

/**
 * Queues that play ARAM: Mayhem (`gameMode: "KIWI"`, see docs/lcu.md): 2400 matchmade, 3270 custom
 * games, 2410 the peak queue. The "Classic" variants (`KIWI_JADE`: 2450, 3280) have their own
 * data and are not included.
 */
export const MAYHEM_QUEUE_IDS = new Set([2400, 3270, 2410])

/** @type {ChampSelectState} */
export const INACTIVE = Object.freeze({
  active: false,
  queueId: null,
  mayhem: false,
  championId: null,
  phase: null,
})

const sessionSchema = z.object({
  queueId: z.number().catch(0),
  localPlayerCellId: z.number().catch(-1),
  myTeam: z.array(z.object({ cellId: z.number(), championId: z.number().catch(0) })),
  timer: z.object({ phase: z.string().catch('') }).catch({ phase: '' }),
})

/**
 * The state for a champ select session from the client (REST or event payload). Null when the
 * payload is not a session at all.
 *
 * @param {unknown} raw
 * @returns {ChampSelectState | null}
 */
export function parseChampSelect(raw) {
  const parsed = sessionSchema.safeParse(raw)
  if (!parsed.success) return null
  const { queueId, localPlayerCellId, myTeam, timer } = parsed.data
  const me = myTeam.find((player) => player.cellId === localPlayerCellId)
  return {
    active: true,
    queueId: queueId > 0 ? queueId : null,
    mayhem: MAYHEM_QUEUE_IDS.has(queueId),
    championId: me && me.championId > 0 ? me.championId : null,
    phase: timer.phase || null,
  }
}

/**
 * Follows the player's champion select: reads it when the client connects (the app may start
 * mid-champ-select), follows the session's websocket events (a bench swap or trade changes the
 * champion), and uses the gameflow phase as a safety net: entering `ChampSelect` reads the session,
 * leaving it ends the champ select. A dodge deletes the session; the next one starts afresh.
 *
 * @param {{ connection: ConnectionService, lcu: Pick<LcuClient, 'get'> }} deps
 */
export function createChampSelectService({ connection, lcu }) {
  const emitter = new EventEmitter()
  /** @type {ChampSelectState} */
  let state = INACTIVE
  // Bumped on every (dis)connect so a read that finishes late is dropped.
  let session = 0
  // Bumped by every relevant event: a read started before an event is older than it, so its
  // answer (say a 404 from just before the champ select began) must not overwrite it.
  let version = 0

  /** @param {ChampSelectState} next */
  function set(next) {
    if (JSON.stringify(next) === JSON.stringify(state)) return
    state = next
    emitter.emit('change', state)
  }

  /** @param {unknown} raw  A session payload; anything else is ignored. */
  function apply(raw) {
    const next = parseChampSelect(raw)
    if (next) set(next)
  }

  /** @param {number} forSession */
  async function read(forSession) {
    const started = version
    const current = () => forSession === session && started === version
    try {
      const raw = await lcu.get(SESSION_URI)
      if (current()) apply(raw)
    } catch (error) {
      // 404: no champion select right now. Other failures change nothing; events follow.
      if (current() && error instanceof LcuError && error.status === 404) set(INACTIVE)
    }
  }

  connection.onStatusChange((status) => {
    session++
    if (status === 'connected') read(session)
    else set(INACTIVE)
  })

  connection.onEvent(({ uri, eventType, data }) => {
    if (connection.getStatus() !== 'connected') return
    if (uri === SESSION_URI) {
      version++
      if (eventType === 'Delete') set(INACTIVE)
      else apply(data)
    } else if (uri === PHASE_URI) {
      version++
      if (eventType !== 'Delete' && data === 'ChampSelect') read(session)
      else set(INACTIVE)
    }
  })

  return {
    /** @returns {ChampSelectState} */
    get: () => state,
    /**
     * @param {(state: ChampSelectState) => void} listener
     * @returns {() => void} unsubscribe
     */
    onChange(listener) {
      emitter.on('change', listener)
      return () => emitter.off('change', listener)
    },
  }
}

/** @typedef {ReturnType<typeof createChampSelectService>} ChampSelectService */
