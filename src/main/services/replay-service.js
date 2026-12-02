import { readdir } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { LcuError } from '../lcu/client.js'

/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */
/** @typedef {import('./connection-service.js').ConnectionService} ConnectionService */

/**
 * Replay states reported by the client (`LolReplaysMetadataState`). Anything else is read as
 * `error`.
 *
 * @typedef {'checking' | 'found' | 'watch' | 'download' | 'downloading' | 'incompatible'
 *   | 'missingOrExpired' | 'retryDownload' | 'lost' | 'error' | 'maxLimitReached'
 *   | 'unsupported'} ReplayState
 *
 * @typedef {Object} Replay
 * @property {number} gameId
 * @property {ReplayState} state
 * @property {number | null} progress  0–100 while downloading, otherwise null.
 *
 * Why the client cannot download or play replays right now; null when it can.
 * @typedef {'disabled' | 'in-game' | 'patching' | null} ReplayBlock
 *
 * The game a replay belongs to, as the match data reports it. The client needs all of it to
 * look up a game it has not seen yet (e.g. another player's game).
 * @typedef {{ gameId: number, gameVersion: string, gameType: string, queueId: number,
 *   endedAt: number }} ReplayGame
 *
 * @typedef {({ ok: true } & T) | { ok: false, error: { code: string, message: string } }} Result
 * @template T
 */

const STATES = new Set([
  'checking',
  'found',
  'watch',
  'download',
  'downloading',
  'incompatible',
  'missingOrExpired',
  'retryDownload',
  'lost',
  'error',
  'maxLimitReached',
  'unsupported',
])

/** Sent with download and watch requests; the client records which screen asked. */
const CONTEXT = { componentType: 'replay-button_match-history' }
const METADATA_URI = /^\/lol-replays\/v1\/metadata\/(\d+)$/

/** @param {unknown} value */
const isGameId = (value) => Number.isSafeInteger(value) && /** @type {number} */ (value) > 0

/**
 * @param {unknown} game
 * @returns {game is ReplayGame}
 */
function isReplayGame(game) {
  const g = /** @type {any} */ (game)
  return (
    !!g &&
    isGameId(g.gameId) &&
    typeof g.gameVersion === 'string' &&
    /^\d+(\.\d+){1,3}$/.test(g.gameVersion) &&
    typeof g.gameType === 'string' &&
    /^[A-Z_]{1,40}$/.test(g.gameType) &&
    Number.isInteger(g.queueId) &&
    g.queueId >= 0 &&
    Number.isSafeInteger(g.endedAt) &&
    g.endedAt > 0
  )
}

/**
 * The client's replay metadata in our shape. `downloadProgress` is only meaningful while
 * downloading (it holds leftover values otherwise).
 *
 * @param {number} gameId
 * @param {unknown} raw
 * @returns {Replay}
 */
export function parseReplay(gameId, raw) {
  const r = /** @type {any} */ (raw)
  const state = STATES.has(r?.state) ? r.state : 'error'
  const progress =
    state === 'downloading' && Number.isFinite(r?.downloadProgress)
      ? Math.min(100, Math.max(0, Math.round(r.downloadProgress)))
      : null
  return { gameId, state, progress }
}

/**
 * @param {unknown} config  `/lol-replays/v1/configuration`
 * @returns {ReplayBlock}
 */
export function replayBlock(config) {
  const c = /** @type {any} */ (config)
  if (!c || c.isReplaysEnabled === false || c.isReplaysForMatchHistoryEnabled === false) {
    return 'disabled'
  }
  if (c.isPlayingGame || c.isPlayingReplay) return 'in-game'
  if (c.isPatching) return 'patching'
  return null
}

const invalid = () => ({
  ok: /** @type {const} */ (false),
  error: { code: 'INVALID_INPUT', message: 'Invalid replay request.' },
})

/** @param {unknown} error */
function failed(error) {
  const message =
    error instanceof LcuError && error.code !== 'HTTP'
      ? 'The League client is not reachable.'
      : 'The League client could not handle the replay request.'
  return { ok: /** @type {const} */ (false), error: { code: 'FAILED', message } }
}

/**
 * Replays through the League client: look up a game's replay, download it, watch it (the client
 * starts the game in replay mode), and open the folder the client saves them to. Changes such as
 * download progress arrive as client events and are passed to `onChange` listeners.
 *
 * @param {{
 *   lcu: Pick<LcuClient, 'get' | 'post'>,
 *   connection: Pick<ConnectionService, 'onEvent'>,
 *   openPath: (path: string) => Promise<string>,
 *   listDir?: (path: string) => Promise<string[]>,
 * }} deps  openPath: Electron's `shell.openPath` (resolves '' on success, else an error text).
 *   listDir: file names in a folder (for tests).
 */
export function createReplayService({ lcu, connection, openPath, listDir = readdir }) {
  /** @type {Set<(replay: Replay) => void>} */
  const listeners = new Set()
  connection.onEvent((event) => {
    const match = METADATA_URI.exec(event.uri)
    if (!match || event.eventType === 'Delete' || listeners.size === 0) return
    const replay = parseReplay(Number(match[1]), event.data)
    for (const listener of listeners) listener(replay)
  })

  async function block() {
    return replayBlock(await lcu.get('/lol-replays/v1/configuration'))
  }

  /** The client's replay folder, or null when it reports something unusable. */
  async function folder() {
    const path = await lcu.get('/lol-replays/v1/rofls/path')
    return typeof path === 'string' && isAbsolute(path) && !path.includes('\0') ? path : null
  }

  /**
   * Whether the game's replay file (`<platform>-<gameId>.rofl`) is in the replay folder. True
   * when the folder cannot be read, so the client's own answer stands.
   *
   * @param {number} gameId
   */
  async function hasFile(gameId) {
    try {
      const path = await folder()
      if (!path) return true
      const suffix = `-${gameId}.rofl`
      return (await listDir(path)).some((name) => name.toLowerCase().endsWith(suffix))
    } catch {
      return true
    }
  }

  /**
   * The client remembers a downloaded replay even after its file is deleted, and then ignores
   * download requests. A deleted file shows as downloadable again.
   *
   * @param {Replay} replay
   * @returns {Promise<Replay>}
   */
  async function checkFile(replay) {
    if (replay.state !== 'watch' && replay.state !== 'found') return replay
    return (await hasFile(replay.gameId)) ? replay : { ...replay, state: 'download' }
  }

  return {
    /**
     * A game's replay, and whether replays can be used right now. The client only knows games
     * it has seen; others are registered with it first, as the client's own match history does.
     *
     * @param {unknown} game  ReplayGame
     * @returns {Promise<Result<{ replay: Replay, block: ReplayBlock }>>}
     */
    async getReplay(game) {
      if (!isReplayGame(game)) return invalid()
      const path = `/lol-replays/v1/metadata/${game.gameId}`
      try {
        let raw
        try {
          raw = await lcu.get(path)
        } catch (error) {
          if (!(error instanceof LcuError && error.status === 404)) throw error
          await lcu.post(`/lol-replays/v2/metadata/${game.gameId}/create`, {
            gameVersion: game.gameVersion,
            gameType: game.gameType,
            queueId: game.queueId,
            gameEnd: game.endedAt,
          })
          raw = await lcu.get(path)
        }
        const replay = await checkFile(parseReplay(game.gameId, raw))
        return { ok: true, replay, block: await block() }
      } catch (error) {
        return failed(error)
      }
    },

    /**
     * Start downloading; progress arrives through `onChange`.
     *
     * @param {unknown} gameId
     * @returns {Promise<Result<{}>>}
     */
    async download(gameId) {
      if (!isGameId(gameId)) return invalid()
      try {
        // A replay the client still thinks is downloaded (its file was deleted): the client only
        // notices when asked to play it, which, with the file missing, starts nothing and resets
        // the replay to downloadable.
        const known = parseReplay(gameId, await lcu.get(`/lol-replays/v1/metadata/${gameId}`))
        if ((known.state === 'watch' || known.state === 'found') && !(await hasFile(gameId))) {
          await lcu.post(`/lol-replays/v1/rofls/${gameId}/watch`, CONTEXT)
        }
        await lcu.post(`/lol-replays/v1/rofls/${gameId}/download`, CONTEXT)
        return { ok: true }
      } catch (error) {
        return failed(error)
      }
    },

    /**
     * Play a downloaded replay; the client starts the game.
     *
     * @param {unknown} gameId
     * @returns {Promise<Result<{}>>}
     */
    async watch(gameId) {
      if (!isGameId(gameId)) return invalid()
      try {
        const why = await block()
        if (why) {
          return {
            ok: false,
            error: { code: 'BLOCKED', message: BLOCK_MESSAGES[why] },
          }
        }
        await lcu.post(`/lol-replays/v1/rofls/${gameId}/watch`, CONTEXT)
        return { ok: true }
      } catch (error) {
        return failed(error)
      }
    },

    /**
     * Open the client's replay folder in the file manager.
     *
     * @returns {Promise<Result<{}>>}
     */
    async openFolder() {
      try {
        const path = await folder()
        if (!path) {
          return { ok: false, error: { code: 'FAILED', message: 'The replay folder is unknown.' } }
        }
        const problem = await openPath(path)
        return problem
          ? {
              ok: false,
              error: { code: 'FAILED', message: 'The replay folder could not be opened.' },
            }
          : { ok: true }
      } catch (error) {
        return failed(error)
      }
    },

    /**
     * @param {(replay: Replay) => void} listener
     * @returns {() => void} unsubscribe
     */
    onChange(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/** @type {Record<'disabled' | 'in-game' | 'patching', string>} */
export const BLOCK_MESSAGES = {
  disabled: 'Replays are turned off in the League client.',
  'in-game': 'Replays cannot be watched while a game or replay is running.',
  patching: 'Replays are unavailable while the League client is updating.',
}

/** @typedef {ReturnType<typeof createReplayService>} ReplayService */
