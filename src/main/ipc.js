import { app, BrowserWindow, ipcMain } from 'electron'
import { IPC } from '@shared/ipc-channels.js'
import { SettingsValidationError } from './settings/store.js'
import { bringToFrontSoon } from './window-front.js'

/** @typedef {import('./services/index.js').Services} Services */

/**
 * Registers every IPC handler. Handlers delegate to the service layer
 * (src/main/services); they never talk to LCU or SGP directly.
 *
 * @param {Services} services
 */
export function registerIpc(services) {
  ipcMain.handle(IPC.APP_GET_INFO, () => ({ version: app.getVersion() }))

  // The window that asks (the app's own) comes in front of the League client or the game.
  ipcMain.handle(IPC.APP_BRING_TO_FRONT, (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win) bringToFrontSoon(win, { log: (message) => console.log(`[front] ${message}`) })
  })

  ipcMain.handle(IPC.CLIENT_STATE, () => services.clientState.get())
  services.clientState.onChange((state) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.CLIENT_STATE_CHANGED, state)
    }
  })

  ipcMain.handle(IPC.CHAMP_SELECT_STATE, () => services.champSelect.get())
  services.champSelect.onChange((state) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.CHAMP_SELECT_CHANGED, state)
    }
  })

  ipcMain.handle(IPC.MATCH_ROSTER_STATE, () => services.matchRoster.get())
  services.matchRoster.onChange((state) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.MATCH_ROSTER_CHANGED, state)
    }
  })

  ipcMain.handle(IPC.POST_GAME_STATE, () => services.postGame.get())
  services.postGame.onChange((state) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.POST_GAME_CHANGED, state)
    }
  })

  ipcMain.handle(IPC.OVERLAY_STATE, () => services.overlay.get())

  ipcMain.handle(IPC.AUGMENT_STATE, () => services.augments.get())
  services.augments.onChange((state) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.AUGMENT_CHANGED, state)
    }
  })

  ipcMain.handle(IPC.SETTINGS_GET, () => services.settings.get())
  // Errors thrown across IPC reach the renderer as a flattened string, so validation problems
  // are returned as data instead.
  ipcMain.handle(IPC.SETTINGS_UPDATE, async (_event, patch) => {
    try {
      return { ok: true, settings: await services.settings.update(patch) }
    } catch (error) {
      if (error instanceof SettingsValidationError) return { ok: false, issues: error.issues }
      return { ok: false, issues: ['Could not save settings.'] }
    }
  })

  // Match history: every handler returns { ok, ... } data; inputs are validated in the service.
  const history = services.matchHistory
  ipcMain.handle(IPC.PLAYER_LOOKUP, (_event, riotId) => history.lookupPlayer(riotId))
  ipcMain.handle(IPC.PLAYER_GET, (_event, puuid) => history.getPlayer(puuid))
  ipcMain.handle(IPC.PLAYER_RANKED, (_event, puuid) => history.getPlayerRanked(puuid))
  ipcMain.handle(IPC.MATCH_HISTORY, (_event, request) => history.getMatchHistory(request))
  ipcMain.handle(IPC.GAME_DATA_NAMES, (_event, kind) => history.getNames(kind))
  ipcMain.handle(IPC.GAME_DATA_AUGMENT_RARITIES, () => history.getAugmentRarities())
  ipcMain.handle(IPC.GAME_DATA_CHAMPION_ALIASES, () => history.getChampionAliases())

  // ARAM: Mayhem stats; input is validated in the service.
  const mayhem = services.mayhem
  ipcMain.handle(IPC.MAYHEM_CHAMPION, (_event, championId) => mayhem.getMayhemChampion(championId))
  ipcMain.handle(IPC.MAYHEM_TIERS, () => mayhem.getMayhemTiers())
  ipcMain.handle(IPC.CHAMPION_BUILD, (_event, request) => mayhem.getChampionBuild(request))
  ipcMain.handle(IPC.MAYHEM_APPLY_SPELLS, (_event, request) =>
    services.buildImport.applySpells(request?.spell1Id, request?.spell2Id),
  )
  // With no request it is normal ARAM's build (the Mayhem page); with one, a mode's.
  ipcMain.handle(IPC.MAYHEM_IMPORT_ITEM_SET, (_event, championId, request) =>
    request === undefined
      ? services.itemSets.importItemSet(championId)
      : services.itemSets.importItemSetFor(championId, request),
  )
  ipcMain.handle(IPC.RUNES_IMPORT, (_event, championId, request) =>
    services.runes.importRunesFor(championId, request),
  )

  // Choose from the champions on offer at the start; the service checks it is one of them.
  ipcMain.handle(IPC.CHAMPION_PICK, (_event, championId) => services.pick.pick(championId))

  // Swap with the bench in a champion select; the service checks the champion is on it.
  ipcMain.handle(IPC.BENCH_SWAP, (_event, championId) => services.bench.swap(championId))

  // Rewards to claim; the service validates the request.
  ipcMain.handle(IPC.REWARDS_LIST, () => services.rewards.list())
  ipcMain.handle(IPC.REWARDS_CLAIM, (_event, request) => services.rewards.claim(request))

  // Replays through the League client; inputs are validated in the service.
  const replays = services.replays
  ipcMain.handle(IPC.REPLAY_GET, (_event, game) => replays.getReplay(game))
  ipcMain.handle(IPC.REPLAY_DOWNLOAD, (_event, gameId) => replays.download(gameId))
  ipcMain.handle(IPC.REPLAY_WATCH, (_event, gameId) => replays.watch(gameId))
  ipcMain.handle(IPC.REPLAY_OPEN_FOLDER, () => replays.openFolder())
  replays.onChange((replay) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.REPLAY_CHANGED, replay)
    }
  })

  ipcMain.handle(IPC.SGP_STATUS, () => services.sgp.getStatus())
  ipcMain.handle(IPC.SGP_CHECK, () => services.sgp.check())
  services.sgp.onStatusChange((status) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.SGP_STATUS_CHANGED, status)
    }
  })
}
