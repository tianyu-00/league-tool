import { EventEmitter } from 'node:events'

/** @typedef {import('./champ-select-service.js').ChampSelectService} ChampSelectService */
/** @typedef {import('./champ-select-service.js').ChampSelectPlayer} ChampSelectPlayer */
/** @typedef {import('./post-game-service.js').PostGameService} PostGameService */
/** @typedef {import('./post-game-service.js').RosterPlayer} RosterPlayer */

/**
 * The ten players of the match the player is in or just played, from the champion select until the
 * next one starts.
 *
 * @typedef {Object} MatchRoster
 * @property {'none' | 'champ-select' | 'game' | 'after'} source  Where the list came from last: the
 *   champion select, the running game, or the finished game's numbers.
 * @property {number | null} queueId  The match's queue (the champion select tells it; for a game
 *   seen only afterwards it is worked out from the mode, or null).
 * @property {RosterPlayer[]} players
 */

/** @type {MatchRoster} */
export const NO_ROSTER = Object.freeze({ source: 'none', queueId: null, players: [] })

// A queue to compare a finished game's mode with, when its own queue is not known.
const MODE_QUEUE = /** @type {Record<string, number>} */ ({ KIWI: 2400, ARAM: 450 })

/** @param {ChampSelectPlayer} p @returns {RosterPlayer} */
const fromChampSelect = (p) => ({
  team: p.team,
  kind: p.kind,
  isMe: p.isMe,
  championId: p.championId,
  position: p.position,
  puuid: p.puuid,
  gameName: p.gameName,
  tagLine: p.tagLine,
})

/**
 * Follows the match: the champion select fills the roster, a finished game replaces it with both
 * teams as the client names them, and the next champion select starts it over. The list is only
 * in memory. Players the client does not name stay unnamed, whichever source they come from.
 *
 * @param {{
 *   champSelect: Pick<ChampSelectService, 'get' | 'onChange'>,
 *   postGame: Pick<PostGameService, 'get' | 'onChange'>,
 * }} deps
 */
export function createMatchRosterService({ champSelect, postGame }) {
  const emitter = new EventEmitter()
  /** @type {MatchRoster} */
  let state = NO_ROSTER
  // The last finished game already put in the roster.
  let lastSeq = postGame.get().seq

  /** @param {MatchRoster} next */
  function set(next) {
    if (JSON.stringify(next) === JSON.stringify(state)) return
    state = next
    emitter.emit('change', state)
  }

  /** @param {import('./champ-select-service.js').ChampSelectState} cs */
  function fromState(cs) {
    // Only a running champion select writes the roster; when it ends the list stays as it was.
    if (!cs.active || cs.players.length === 0) return
    set({ source: 'champ-select', queueId: cs.queueId, players: cs.players.map(fromChampSelect) })
  }

  /** @param {import('./post-game-service.js').PostGameState} pg */
  function fromPostGame(pg) {
    if (pg.status !== 'ready' || !pg.summary || pg.seq <= lastSeq) return
    lastSeq = pg.seq
    const { summary } = pg
    if (summary.players.length === 0) return
    const queueId =
      state.source !== 'none'
        ? state.queueId
        : Number.isInteger(Number(summary.queueType)) && Number(summary.queueType) > 0
          ? Number(summary.queueType)
          : (MODE_QUEUE[summary.mode] ?? null)
    set({ source: 'after', queueId, players: summary.players })
  }

  champSelect.onChange(fromState)
  postGame.onChange(fromPostGame)
  fromState(champSelect.get())

  return {
    /** @returns {MatchRoster} */
    get: () => state,
    /**
     * @param {(roster: MatchRoster) => void} listener
     * @returns {() => void} unsubscribe
     */
    onChange(listener) {
      emitter.on('change', listener)
      return () => emitter.off('change', listener)
    },
  }
}

/** @typedef {ReturnType<typeof createMatchRosterService>} MatchRosterService */
