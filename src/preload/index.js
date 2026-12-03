import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '@shared/ipc-channels.js'

/**
 * The only surface the renderer sees (`window.api`). Expose narrow,
 * purpose-specific functions; never expose ipcRenderer or Node APIs directly.
 */
const api = {
  getAppInfo: () => ipcRenderer.invoke(IPC.APP_GET_INFO),

  /** @returns {Promise<{ status: string, summoner: object | null, phase: string | null }>} */
  getClientState: () => ipcRenderer.invoke(IPC.CLIENT_STATE),

  /**
   * @param {(state: { status: string, summoner: object | null, phase: string | null }) => void} callback
   * @returns {() => void} unsubscribe
   */
  onClientStateChange(callback) {
    // Pass only the payload; the IPC event object must not reach the renderer.
    const listener = (_event, state) => callback(state)
    ipcRenderer.on(IPC.CLIENT_STATE_CHANGED, listener)
    return () => ipcRenderer.removeListener(IPC.CLIENT_STATE_CHANGED, listener)
  },

  /** @returns {Promise<{ installDir: string | null, regionOverride: string | null, sidebarCollapsed: boolean }>} */
  getSettings: () => ipcRenderer.invoke(IPC.SETTINGS_GET),

  /**
   * @param {object} patch  Validated in main; unknown keys or bad values are rejected.
   * @returns {Promise<{ ok: true, settings: object } | { ok: false, issues: string[] }>}
   */
  updateSettings: (patch) => ipcRenderer.invoke(IPC.SETTINGS_UPDATE, patch),

  /**
   * Whether remote data (Riot's servers) works for the logged-in player.
   *
   * @returns {Promise<{ state: 'unavailable' | 'checking' | 'ok' | 'error', region: string | null, error: string | null }>}
   */
  getSgpStatus: () => ipcRenderer.invoke(IPC.SGP_STATUS),

  /** Check again; resolves with the new status. */
  checkSgp: () => ipcRenderer.invoke(IPC.SGP_CHECK),

  // Match history. Every call resolves to { ok: true, ... } or { ok: false, error: { code, message } }.

  /** @param {string} riotId  e.g. `Name#TAG` */
  lookupPlayer: (riotId) => ipcRenderer.invoke(IPC.PLAYER_LOOKUP, riotId),

  /** @param {string} [puuid]  Omit for the logged-in player. */
  getPlayer: (puuid) => ipcRenderer.invoke(IPC.PLAYER_GET, puuid),

  /** @param {string} puuid */
  getPlayerRanked: (puuid) => ipcRenderer.invoke(IPC.PLAYER_RANKED, puuid),

  /**
   * @param {{ puuid: string, start?: number, count?: number }} request  count 1–20 (default 10).
   * @returns {Promise<{ ok: true, games: object[], hasMore: boolean } | { ok: false, error: { code: string, message: string } }>}
   */
  getMatchHistory: (request) => ipcRenderer.invoke(IPC.MATCH_HISTORY, request),

  /**
   * Names in the client's language.
   *
   * @param {'champion' | 'item' | 'summoner-spell' | 'rune' | 'rune-style' | 'augment' | 'queue'} kind
   * @returns {Promise<Record<number, string>>}
   */
  getGameNames: (kind) => ipcRenderer.invoke(IPC.GAME_DATA_NAMES, kind),

  /**
   * Each augment's rarity, for the border around its icon.
   *
   * @returns {Promise<Record<number, 'silver' | 'gold' | 'prismatic'>>}
   */
  getAugmentRarities: () => ipcRenderer.invoke(IPC.GAME_DATA_AUGMENT_RARITIES),

  // Replays through the League client. Calls resolve to { ok: true, ... } or { ok: false, error }.

  /**
   * A game's replay state, and why replays are unavailable right now (null when they are not).
   *
   * @param {{ gameId: number, gameVersion: string, gameType: string, queueId: number, endedAt: number }} game
   * @returns {Promise<{ ok: true, replay: { gameId: number, state: string, progress: number | null }, block: 'disabled' | 'in-game' | 'patching' | null } | { ok: false, error: { code: string, message: string } }>}
   */
  getReplay: (game) => ipcRenderer.invoke(IPC.REPLAY_GET, game),

  /** @param {number} gameId */
  downloadReplay: (gameId) => ipcRenderer.invoke(IPC.REPLAY_DOWNLOAD, gameId),

  /** @param {number} gameId */
  watchReplay: (gameId) => ipcRenderer.invoke(IPC.REPLAY_WATCH, gameId),

  openReplaysFolder: () => ipcRenderer.invoke(IPC.REPLAY_OPEN_FOLDER),

  /**
   * Replay changes (state, download progress) as the client reports them.
   *
   * @param {(replay: { gameId: number, state: string, progress: number | null }) => void} callback
   * @returns {() => void} unsubscribe
   */
  onReplayChange(callback) {
    const listener = (_event, replay) => callback(replay)
    ipcRenderer.on(IPC.REPLAY_CHANGED, listener)
    return () => ipcRenderer.removeListener(IPC.REPLAY_CHANGED, listener)
  },

  /**
   * @param {(status: { state: string, region: string | null, error: string | null }) => void} callback
   * @returns {() => void} unsubscribe
   */
  onSgpStatusChange(callback) {
    const listener = (_event, status) => callback(status)
    ipcRenderer.on(IPC.SGP_STATUS_CHANGED, listener)
    return () => ipcRenderer.removeListener(IPC.SGP_STATUS_CHANGED, listener)
  },
}

contextBridge.exposeInMainWorld('api', api)
