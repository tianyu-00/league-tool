import { app, BrowserWindow, ipcMain } from 'electron'
import { IPC } from '@shared/ipc-channels.js'
import { SettingsValidationError } from './settings/store.js'

/** @typedef {import('./services/index.js').Services} Services */

/**
 * Registers every IPC handler. Handlers delegate to the service layer
 * (src/main/services); they never talk to LCU or SGP directly.
 *
 * @param {Services} services
 */
export function registerIpc(services) {
  const debugLog = services.debugLog

  /**
   * `ipcMain.handle` that tells the debug log what the page asked and what it got back (only while
   * debug mode is on; with it off the handler runs as it is).
   *
   * @param {string} channel
   * @param {(event: import('electron').IpcMainInvokeEvent, ...args: any[]) => any} handler
   */
  function handle(channel, handler) {
    ipcMain.handle(channel, async (event, ...args) => {
      if (!debugLog.isOn()) return handler(event, ...args)
      const started = Date.now()
      try {
        const result = await handler(event, ...args)
        debugLog.record({
          source: 'ipc',
          message: channel,
          data: { ms: Date.now() - started, args, result },
        })
        return result
      } catch (error) {
        debugLog.record({
          source: 'ipc',
          level: 'warn',
          message: `${channel} failed`,
          data: { ms: Date.now() - started, args, error: /** @type {Error} */ (error)?.message },
        })
        throw error
      }
    })
  }

  // The Log page: not logged itself (it would log its own reading), and new entries reach the page
  // in batches, so a busy stretch (the client pushes a lot in a champion select) is a few messages.
  ipcMain.handle(IPC.LOG_ENTRIES, () => debugLog.entries())
  ipcMain.handle(IPC.LOG_CLEAR, () => debugLog.clear())
  ipcMain.handle(IPC.LOG_OPEN_FOLDER, () => services.openLogFolder())
  ipcMain.handle(IPC.SAMPLE_LOAD, () => services.sample.load())
  /** @type {import('./debug/logger.js').LogEntry[]} */
  let pending = []
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null
  debugLog.onEntry((entry) => {
    pending.push(entry)
    if (timer) return
    timer = setTimeout(() => {
      const batch = pending
      pending = []
      timer = null
      for (const win of BrowserWindow.getAllWindows()) win.webContents.send(IPC.LOG_PUSHED, batch)
    }, 250)
  })
  debugLog.onClear(() => {
    pending = []
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send(IPC.LOG_CLEARED)
  })

  handle(IPC.APP_GET_INFO, () => ({ version: app.getVersion() }))

  handle(IPC.UPDATE_STATE, () => services.update.get())
  handle(IPC.UPDATE_CHECK, () => services.update.check())
  handle(IPC.UPDATE_DOWNLOAD, () => services.update.download())
  handle(IPC.UPDATE_INSTALL, () => services.update.install())
  services.update.onChange((state) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.UPDATE_CHANGED, state)
    }
  })

  handle(IPC.CLIENT_STATE, () => services.clientState.get())
  services.clientState.onChange((state) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.CLIENT_STATE_CHANGED, state)
    }
  })

  handle(IPC.CHAMP_SELECT_STATE, () => services.champSelect.get())
  services.champSelect.onChange((state) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.CHAMP_SELECT_CHANGED, state)
    }
  })

  handle(IPC.MATCH_ROSTER_STATE, () => services.matchRoster.get())
  services.matchRoster.onChange((state) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.MATCH_ROSTER_CHANGED, state)
    }
  })

  handle(IPC.POST_GAME_STATE, () => services.postGame.get())
  services.postGame.onChange((state) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.POST_GAME_CHANGED, state)
    }
  })

  handle(IPC.OVERLAY_STATE, () => services.overlay.get())
  handle(IPC.ADVICE_STATE, () => services.itemAdvice.get())
  handle(IPC.AI_TEST, () => services.itemAdvice.testConnection())

  handle(IPC.AUGMENT_STATE, () => services.augments.get())
  services.augments.onChange((state) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.AUGMENT_CHANGED, state)
    }
  })

  handle(IPC.SETTINGS_GET, () => services.settings.get())
  // Errors thrown across IPC reach the renderer as a flattened string, so validation problems
  // are returned as data instead.
  handle(IPC.SETTINGS_UPDATE, async (_event, patch) => {
    try {
      return { ok: true, settings: await services.settings.update(patch) }
    } catch (error) {
      if (error instanceof SettingsValidationError) return { ok: false, issues: error.issues }
      console.warn('Could not save settings:', /** @type {Error} */ (error)?.message ?? error)
      return { ok: false, issues: ['Could not save settings.'] }
    }
  })

  // Match history: every handler returns { ok, ... } data; inputs are validated in the service.
  const history = services.matchHistory
  handle(IPC.PLAYER_LOOKUP, (_event, riotId) => history.lookupPlayer(riotId))
  handle(IPC.PLAYER_GET, (_event, puuid) => history.getPlayer(puuid))
  handle(IPC.PLAYER_RANKED, (_event, puuid) => history.getPlayerRanked(puuid))
  handle(IPC.MATCH_HISTORY, (_event, request) => history.getMatchHistory(request))
  handle(IPC.GAME_DATA_NAMES, (_event, kind) => history.getNames(kind))
  handle(IPC.GAME_DATA_AUGMENT_RARITIES, () => history.getAugmentRarities())
  handle(IPC.GAME_DATA_CHAMPION_ALIASES, () => history.getChampionAliases())

  // ARAM: Mayhem stats; input is validated in the service.
  const mayhem = services.mayhem
  handle(IPC.MAYHEM_CHAMPION, (_event, championId, source) =>
    mayhem.getMayhemChampion(championId, source),
  )
  handle(IPC.MAYHEM_TIERS, (_event, source) => mayhem.getMayhemTiers(source))
  handle(IPC.ARENA_CHAMPION, (_event, championId) => mayhem.getArenaChampion(championId))
  handle(IPC.ARENA_TIERS, () => mayhem.getArenaTiers())
  handle(IPC.CHAMPION_BUILD, (_event, request) => mayhem.getChampionBuild(request))
  handle(IPC.MAYHEM_APPLY_SPELLS, (_event, request) =>
    services.buildImport.applySpells(request?.spell1Id, request?.spell2Id),
  )
  // With no request it is normal ARAM's build (the Mayhem page); with one, a mode's.
  handle(IPC.MAYHEM_IMPORT_ITEM_SET, (_event, championId, request) =>
    request === undefined
      ? services.itemSets.importItemSet(championId)
      : services.itemSets.importItemSetFor(championId, request),
  )
  handle(IPC.RUNES_IMPORT, (_event, championId, request) =>
    services.runes.importRunesFor(championId, request),
  )

  // Choose from the champions on offer at the start; the service checks it is one of them.
  handle(IPC.CHAMPION_PICK, (_event, championId) => services.pick.pick(championId))

  // Swap with the bench in a champion select; the service checks the champion is on it.
  handle(IPC.BENCH_SWAP, (_event, championId) => services.bench.swap(championId))

  // Rewards to claim; the service validates the request.
  handle(IPC.REWARDS_LIST, () => services.rewards.list())
  handle(IPC.REWARDS_CLAIM, (_event, request) => services.rewards.claim(request))

  // Replays through the League client; inputs are validated in the service.
  const replays = services.replays
  handle(IPC.REPLAY_GET, (_event, game) => replays.getReplay(game))
  handle(IPC.REPLAY_DOWNLOAD, (_event, gameId) => replays.download(gameId))
  handle(IPC.REPLAY_WATCH, (_event, gameId) => replays.watch(gameId))
  handle(IPC.REPLAY_OPEN_FOLDER, () => replays.openFolder())
  replays.onChange((replay) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.REPLAY_CHANGED, replay)
    }
  })

  handle(IPC.SGP_STATUS, () => services.sgp.getStatus())
  handle(IPC.SGP_CHECK, () => services.sgp.check())
  services.sgp.onStatusChange((status) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.SGP_STATUS_CHANGED, status)
    }
  })
}
