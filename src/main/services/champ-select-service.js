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
 * @property {boolean} arena  An Arena champion select (`ARENA_QUEUE_IDS`).
 * @property {number | null} championId  The player's champion right now (assigned, and changed
 *   by bench swaps and trades); null before one is assigned or for a spectator.
 * @property {string | null} phase  `timer.phase`, e.g. `BAN_PICK`, `FINALIZATION`.
 * @property {boolean} benchEnabled  The mode has a bench to swap with (ARAM, ARAM: Mayhem).
 * @property {number[]} bench  The champions on the bench right now, in the client's order.
 * @property {boolean} pickPending  The player has a champion to choose from the few the client
 *   offers at the start (ARAM, ARAM: Mayhem) and has not chosen yet.
 * @property {number[]} choices  The champions on offer while `pickPending`, else empty.
 * @property {ChampSelectPlayer[]} players  Everyone the client lists, both teams (see below).
 *
 * @typedef {Object} ChampSelectPlayer
 * @property {number} cellId
 * @property {'mine' | 'theirs'} team
 * @property {'player' | 'bot' | 'hidden'} kind  `player`: a person the client shows by name (so
 *   `puuid`, `gameName` and `tagLine` are set). `bot`: shown, but has no name. `hidden`: the
 *   client does not show who it is (`nameVisibilityType` is not `VISIBLE`); nothing about them is
 *   kept, and nothing is ever looked up for them.
 * @property {boolean} isMe
 * @property {number | null} championId  Picked or hovered; null before one is chosen.
 * @property {string | null} position  Assigned position, e.g. `utility`; null if none.
 * @property {string | null} puuid
 * @property {string | null} gameName
 * @property {string | null} tagLine
 */

const SESSION_URI = '/lol-champ-select/v1/session'
const PHASE_URI = '/lol-gameflow/v1/gameflow-phase'
// The few champions the client offers at the start of an ARAM or ARAM: Mayhem champion select
// (answers 404 once the player has chosen).
const SUBSET_URI = '/lol-lobby-team-builder/champ-select/v1/subset-champion-list'

/**
 * Queues that play ARAM: Mayhem (`gameMode: "KIWI"`, see docs/lcu.md): 2400 matchmade, 3270 custom
 * games, 2410 the peak queue. The "Classic" variants (`KIWI_JADE`: 2450, 3280) have their own
 * data and are not included.
 */
export const MAYHEM_QUEUE_IDS = new Set([2400, 3270, 2410])

/**
 * Queues that play Arena (`gameMode: "CHERRY"`): 1750 is "Arena 3x6" (seen on the live client, EUW,
 * 2026-12-25: six teams of three), 1700 and 1710 the older 2v2v2v2 queues.
 */
export const ARENA_QUEUE_IDS = new Set([1700, 1710, 1750])

/** @type {ChampSelectState} */
export const INACTIVE = Object.freeze({
  active: false,
  queueId: null,
  mayhem: false,
  arena: false,
  championId: null,
  phase: null,
  benchEnabled: false,
  bench: [],
  pickPending: false,
  choices: [],
  players: [],
})

const playerSchema = z.object({
  cellId: z.number(),
  championId: z.number().catch(0),
  assignedPosition: z.string().catch(''),
  puuid: z.string().catch(''),
  gameName: z.string().catch(''),
  tagLine: z.string().catch(''),
  // Missing means unknown, which counts as hidden.
  nameVisibilityType: z.string().catch(''),
})

const sessionSchema = z.object({
  queueId: z.number().catch(0),
  localPlayerCellId: z.number().catch(-1),
  myTeam: z.array(playerSchema),
  theirTeam: z.array(playerSchema).catch([]),
  timer: z.object({ phase: z.string().catch('') }).catch({ phase: '' }),
  benchEnabled: z.boolean().catch(false),
  allowSubsetChampionPicks: z.boolean().catch(false),
  // Rounds of actions (picks, bans); only the player's own pick matters here.
  actions: z
    .array(
      z.array(
        z.object({
          actorCellId: z.number().catch(-1),
          type: z.string().catch(''),
          isInProgress: z.boolean().catch(false),
          completed: z.boolean().catch(false),
        }),
      ),
    )
    .catch([]),
  benchChampions: z.array(z.object({ championId: z.number().catch(0) })).catch([]),
})

/**
 * @param {z.infer<typeof playerSchema>} p
 * @param {'mine' | 'theirs'} team
 * @param {number} localCell
 * @returns {ChampSelectPlayer}
 */
function toPlayer(p, team, localCell) {
  const visible = p.nameVisibilityType === 'VISIBLE'
  const person = visible && p.puuid !== '' && p.gameName !== '' && p.tagLine !== ''
  return {
    cellId: p.cellId,
    team,
    kind: person ? 'player' : visible && p.gameName === '' ? 'bot' : 'hidden',
    isMe: team === 'mine' && p.cellId === localCell,
    championId: p.championId > 0 ? p.championId : null,
    position: p.assignedPosition || null,
    // Only a player the client names is carried further.
    puuid: person ? p.puuid : null,
    gameName: person ? p.gameName : null,
    tagLine: person ? p.tagLine : null,
  }
}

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
  const {
    queueId,
    localPlayerCellId,
    myTeam,
    theirTeam,
    timer,
    benchEnabled,
    benchChampions,
    allowSubsetChampionPicks,
    actions,
  } = parsed.data
  const me = myTeam.find((player) => player.cellId === localPlayerCellId)
  return {
    active: true,
    queueId: queueId > 0 ? queueId : null,
    mayhem: MAYHEM_QUEUE_IDS.has(queueId),
    arena: ARENA_QUEUE_IDS.has(queueId),
    championId: me && me.championId > 0 ? me.championId : null,
    phase: timer.phase || null,
    benchEnabled,
    bench: benchChampions.map((c) => c.championId).filter((id) => id > 0),
    pickPending:
      allowSubsetChampionPicks &&
      actions
        .flat()
        .some(
          (a) =>
            a.actorCellId === localPlayerCellId &&
            a.type === 'pick' &&
            a.isInProgress &&
            !a.completed,
        ),
    choices: [],
    players: [
      ...myTeam.map((p) => toPlayer(p, 'mine', localPlayerCellId)),
      ...theirTeam.map((p) => toPlayer(p, 'theirs', localPlayerCellId)),
    ],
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
    if (!next.pickPending) choices = []
    if (JSON.stringify(next) === JSON.stringify(state)) return
    state = next
    emitter.emit('change', state)
  }

  // The champions on offer at the start, read once per pick (they are not in the session).
  /** @type {number[]} */
  let choices = []
  let loadingChoices = false

  async function loadChoices() {
    loadingChoices = true
    try {
      const raw = await lcu.get(SUBSET_URI)
      const ids = Array.isArray(raw) ? raw.filter((id) => Number.isInteger(id) && id > 0) : []
      if (ids.length > 0 && state.pickPending) {
        choices = ids
        set({ ...state, choices })
      }
    } catch {
      // not there (yet, or any more): the next session update asks again
    } finally {
      loadingChoices = false
    }
  }

  /** @param {unknown} raw  A session payload; anything else is ignored. */
  function apply(raw) {
    const next = parseChampSelect(raw)
    if (!next) return
    if (!next.pickPending) choices = []
    set({ ...next, choices })
    if (next.pickPending && choices.length === 0 && !loadingChoices) void loadChoices()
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
