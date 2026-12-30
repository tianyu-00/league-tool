import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '@shared/ipc-channels.js'

/**
 * The only surface the renderer sees (`window.api`). Expose narrow,
 * purpose-specific functions; never expose ipcRenderer or Node APIs directly.
 */
const api = {
  getAppInfo: () => ipcRenderer.invoke(IPC.APP_GET_INFO),

  /** The debug log's entries of this run, oldest first. @returns {Promise<any[]>} */
  getLogEntries: () => ipcRenderer.invoke(IPC.LOG_ENTRIES),

  /**
   * New debug log entries, in batches.
   *
   * @param {(entries: any[]) => void} callback
   * @returns {() => void} unsubscribe
   */
  onLogEntries(callback) {
    const listener = (_event, entries) => callback(entries)
    ipcRenderer.on(IPC.LOG_PUSHED, listener)
    return () => ipcRenderer.removeListener(IPC.LOG_PUSHED, listener)
  },

  /** @param {() => void} callback @returns {() => void} unsubscribe */
  onLogCleared(callback) {
    const listener = () => callback()
    ipcRenderer.on(IPC.LOG_CLEARED, listener)
    return () => ipcRenderer.removeListener(IPC.LOG_CLEARED, listener)
  },

  /** Empties the Log page's list (the files are kept). */
  clearLog: () => ipcRenderer.invoke(IPC.LOG_CLEAR),

  /** Debug mode: fills the pages with the last finished game. @returns {Promise<{ ok: boolean, error?: string }>} */
  loadSampleGame: () => ipcRenderer.invoke(IPC.SAMPLE_LOAD),

  /** Opens the folder with the debug log files. @returns {Promise<string>} an error text, or '' */
  openLogFolder: () => ipcRenderer.invoke(IPC.LOG_OPEN_FOLDER),

  /**
   * What the update check knows: `{ status, current, latest, available, none, checkedAt, error }`.
   *
   * @returns {Promise<any>}
   */
  getUpdateState: () => ipcRenderer.invoke(IPC.UPDATE_STATE),

  /**
   * @param {(state: any) => void} callback
   * @returns {() => void} unsubscribe
   */
  onUpdateChange(callback) {
    const listener = (_event, state) => callback(state)
    ipcRenderer.on(IPC.UPDATE_CHANGED, listener)
    return () => ipcRenderer.removeListener(IPC.UPDATE_CHANGED, listener)
  },

  /** Asks GitHub for the latest release now. @returns {Promise<any>} the new state */
  checkForUpdates: () => ipcRenderer.invoke(IPC.UPDATE_CHECK),

  /** Downloads the newer version (installed copies only). @returns {Promise<any>} the state */
  downloadUpdate: () => ipcRenderer.invoke(IPC.UPDATE_DOWNLOAD),

  /** Closes the app and installs the downloaded version. */
  installUpdate: () => ipcRenderer.invoke(IPC.UPDATE_INSTALL),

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

  /**
   * The champion select the player is in: `mayhem` is true in ARAM: Mayhem, `arena` in Arena, `championId` is the
   * player's champion right now (null before one is assigned).
   *
   * @returns {Promise<{ active: boolean, queueId: number | null, mayhem: boolean, arena: boolean, championId: number | null, phase: string | null, benchEnabled: boolean, bench: number[], pickPending: boolean, choices: number[] }>}
   */
  getChampSelectState: () => ipcRenderer.invoke(IPC.CHAMP_SELECT_STATE),

  /**
   * @param {(state: { active: boolean, queueId: number | null, mayhem: boolean, arena: boolean, championId: number | null, phase: string | null, benchEnabled: boolean, bench: number[], pickPending: boolean, choices: number[] }) => void} callback
   * @returns {() => void} unsubscribe
   */
  onChampSelectChange(callback) {
    // Pass only the payload; the IPC event object must not reach the renderer.
    const listener = (_event, state) => callback(state)
    ipcRenderer.on(IPC.CHAMP_SELECT_CHANGED, listener)
    return () => ipcRenderer.removeListener(IPC.CHAMP_SELECT_CHANGED, listener)
  },

  /**
   * The ten players of the current match, from the champion select until the next one starts:
   * `{ source, queueId, players }`. A player the client does not name is `kind: 'hidden'` with no
   * ids.
   *
   * @returns {Promise<{ source: 'none' | 'champ-select' | 'game' | 'after', queueId: number | null, players: any[] }>}
   */
  getMatchRoster: () => ipcRenderer.invoke(IPC.MATCH_ROSTER_STATE),

  /**
   * @param {(roster: { source: 'none' | 'champ-select' | 'game' | 'after', queueId: number | null, players: any[] }) => void} callback
   * @returns {() => void} unsubscribe
   */
  onMatchRosterChange(callback) {
    const listener = (_event, state) => callback(state)
    ipcRenderer.on(IPC.MATCH_ROSTER_CHANGED, listener)
    return () => ipcRenderer.removeListener(IPC.MATCH_ROSTER_CHANGED, listener)
  },

  /**
   * The last game that finished while the app ran (from the client's end-of-game numbers).
   * `status` is `none` before the first one, `loading` while the numbers arrive, `ready` with a
   * `summary`, or `failed`. `seq` rises with every new game.
   *
   * @returns {Promise<{ status: 'none' | 'loading' | 'ready' | 'failed', summary: any, seq: number }>}
   */
  getPostGameState: () => ipcRenderer.invoke(IPC.POST_GAME_STATE),

  /**
   * @param {(state: { status: 'none' | 'loading' | 'ready' | 'failed', summary: any, seq: number }) => void} callback
   * @returns {() => void} unsubscribe
   */
  onPostGameChange(callback) {
    const listener = (_event, state) => callback(state)
    ipcRenderer.on(IPC.POST_GAME_CHANGED, listener)
    return () => ipcRenderer.removeListener(IPC.POST_GAME_CHANGED, listener)
  },

  /**
   * Which augments the player is offered in an ARAM: Mayhem game, read off the screen when
   * the setting is on. `offer` is null when no choice is showing; a card that could not be told
   * has a null `augmentId`.
   *
   * @returns {Promise<{ status: 'off' | 'waiting' | 'preparing' | 'watching' | 'unavailable', reason: string | null, offer: { augmentId: number | null, name: string | null, rarity: string | null }[] | null, seq: number }>}
   */
  getAugmentState: () => ipcRenderer.invoke(IPC.AUGMENT_STATE),

  /**
   * @param {(state: object) => void} callback  Same payload as `getAugmentState`.
   * @returns {() => void} unsubscribe
   */
  onAugmentChange(callback) {
    const listener = (_event, state) => callback(state)
    ipcRenderer.on(IPC.AUGMENT_CHANGED, listener)
    return () => ipcRenderer.removeListener(IPC.AUGMENT_CHANGED, listener)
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
  /** @returns {Promise<{ ok: boolean, message: string }>} */
  testAi: () => ipcRenderer.invoke(IPC.AI_TEST),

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

  /**
   * Each champion's English key by id (`MissFortune`), for searching in any client language.
   *
   * @returns {Promise<Record<number, string>>}
   */
  getChampionAliases: () => ipcRenderer.invoke(IPC.GAME_DATA_CHAMPION_ALIASES),

  // ARAM: Mayhem stats. Calls resolve to { ok: true, ... } or { ok: false, error: { code, message } }.

  /**
   * One champion's Mayhem data. A part that could not be loaded is null and listed in
   * `unavailable` (`build`, `augments`, `combos`, `tier`), so the others can still be shown.
   * Augments carry client ids and a rarity; the build is normal ARAM data (Mayhem has none).
   *
   * @param {number} championId
   * @returns {Promise<{ ok: true, championId: number, tier: { tier: number, rank: number } | null, build: object | null, augments: { id: number, tier: number, score: number, pickRate: number, rarity: 'silver' | 'gold' | 'prismatic' | null }[] | null, combos: { id: number, championId: number, augmentIds: number[], tags: string[], url: string | null }[] | null, unavailable: string[] } | { ok: false, error: { code: string, message: string } }>}
   */
  getMayhemChampion: (championId, source) =>
    ipcRenderer.invoke(IPC.MAYHEM_CHAMPION, championId, source),

  /**
   * The Mayhem champion tier list, best first.
   *
   * @returns {Promise<{ ok: true, tiers: { championId: number, tier: number, rank: number }[] } | { ok: false, error: { code: string, message: string } }>}
   */
  getMayhemTiers: (source) => ipcRenderer.invoke(IPC.MAYHEM_TIERS, source),

  /**
   * A champion in Arena (OP.GG): placements, build, augments with pick rates, teammates that fit.
   *
   * @param {number} championId
   * @returns {Promise<any>}  `{ ok: true, ...ArenaChampion }` or `{ ok: false, error }`.
   */
  getArenaChampion: (championId) => ipcRenderer.invoke(IPC.ARENA_CHAMPION, championId),

  /** The Arena champion tier list, best first. @returns {Promise<any>} */
  getArenaTiers: () => ipcRenderer.invoke(IPC.ARENA_TIERS),

  /**
   * A champion's build in a mode (`aram`, `rift` for Summoner's Rift, `urf`): items, spells the
   * mode allows, skill order and runes; `position` (`top`, `jungle`, `mid`, `adc`, `support`) is
   * for the Rift, the champion's most played role when missing.
   *
   * @param {{ championId: number, mode: 'aram' | 'rift' | 'urf', position?: string | null }} request
   * @returns {Promise<{ ok: true, championId: number, mode: string, position: string | null, positions: { position: string, roleRate: number }[], build: any } | { ok: false, error: { code: string, message: string } }>}
   */
  getChampionBuild: (request) => ipcRenderer.invoke(IPC.CHAMPION_BUILD, request),

  /**
   * Set the player's summoner spells during an ARAM: Mayhem champion select. Flash stays on the
   * key it is on; spells that Mayhem does not allow are refused.
   *
   * @param {number} spell1Id
   * @param {number} spell2Id
   * @returns {Promise<{ ok: true, changed: boolean } | { ok: false, error: { code: string, message: string } }>}
   */
  applySummonerSpells: (spell1Id, spell2Id) =>
    ipcRenderer.invoke(IPC.MAYHEM_APPLY_SPELLS, { spell1Id, spell2Id }),

  /**
   * Import a champion's build into the League client as an item set. It replaces this app's
   * earlier set; the player's own sets stay.
   *
   * @param {number} championId
   * @returns {Promise<{ ok: true, title: string } | { ok: false, error: { code: string, message: string } }>}
   */
  importItemSet: (championId, request) =>
    ipcRenderer.invoke(IPC.MAYHEM_IMPORT_ITEM_SET, championId, request),

  /**
   * Puts one of a champion's most played rune pages in the client (the app's own page).
   *
   * @param {number} championId
   * @param {{ mode: 'aram' | 'rift' | 'urf', position?: string | null, index?: number }} request
   * @returns {Promise<{ ok: true, title: string } | { ok: false, error: { code: string, message: string } }>}
   */
  importRunes: (championId, request) => ipcRenderer.invoke(IPC.RUNES_IMPORT, championId, request),

  /**
   * Chooses the player's champion from the few on offer at the start of an ARAM champion select.
   *
   * @param {number} championId
   * @returns {Promise<{ ok: true } | { ok: false, error: { code: string, message: string } }>}
   */
  pickChampion: (championId) => ipcRenderer.invoke(IPC.CHAMPION_PICK, championId),

  /**
   * Swaps the player's champion with one on the bench (ARAM, ARAM: Mayhem).
   *
   * @param {number} championId
   * @returns {Promise<{ ok: true } | { ok: false, error: { code: string, message: string } }>}
   */
  swapBench: (championId) => ipcRenderer.invoke(IPC.BENCH_SWAP, championId),

  /**
   * What the client holds for the player to claim: `{ grants, missions, events, failed }`.
   *
   * @returns {Promise<{ ok: true, grants: any[], missions: any[], events: any[], failed: string[] } | { ok: false, error: { code: string, message: string } }>}
   */
  listRewards: () => ipcRenderer.invoke(IPC.REWARDS_LIST),

  /**
   * Claims the ticked rewards of one kind.
   *
   * @param {{ kind: 'grant' | 'mission' | 'event', items: { id: string, choices?: string[] }[] }} request
   * @returns {Promise<{ ok: true, results: { id: string, ok: boolean, message?: string }[] } | { ok: false, error: { code: string, message: string } }>}
   */
  claimRewards: (request) => ipcRenderer.invoke(IPC.REWARDS_CLAIM, request),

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
