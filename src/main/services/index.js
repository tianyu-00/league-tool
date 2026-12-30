// Service layer: the only place that combines LCU + SGP and the only API the
// IPC handlers use. Add services here as features land.
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { createLiveClient } from '../live/client.js'
import { createDebugLog } from '../debug/logger.js'
import { hideForPath } from '../debug/redact.js'
import { createTracedFetch } from '../debug/traced-fetch.js'
import { createLcuClient } from '../lcu/client.js'
import { LcuConnection } from '../lcu/connection.js'
import { findCredentials } from '../lcu/lockfile.js'
import { createSettingsStore } from '../settings/store.js'
import { createNameReader } from '../vision/ocr.js'
import { createAugmentService } from './augment-service.js'
import { createAfterGameService } from './after-game-service.js'
import { createAutoQueueService } from './auto-queue-service.js'
import { createAutoAcceptService } from './auto-accept-service.js'
import { createAssetService } from './asset-service.js'
import { createChampSelectService } from './champ-select-service.js'
import { createClientStateService } from './client-state-service.js'
import { createConnectionService } from './connection-service.js'
import { createGameDataService } from './game-data-service.js'
import { createHttp } from '../stats/http.js'
import { createStatsClient } from '../stats/index.js'
import { createUpdateClient } from '../update/client.js'
import { createInstaller } from '../update/installer.js'
import { createMatchHistoryService } from './match-history-service.js'
import { createItemSetService } from './item-set-service.js'
import { createBenchService } from './bench-service.js'
import { createBuildImportService } from './build-import-service.js'
import { createMayhemService } from './mayhem-service.js'
import { createOverlayService } from './overlay-service.js'
import { createItemAdviceService } from './item-advice-service.js'
import { createGeminiClient } from '../ai/gemini.js'
import { createItemMaps } from '../ddragon/item-maps.js'
import { createPlayerService } from './player-service.js'
import { createReplayService } from './replay-service.js'
import { createMatchRosterService } from './match-roster-service.js'
import { createPostGameService } from './post-game-service.js'
import { createPickService } from './pick-service.js'
import { createRewardService } from './reward-service.js'
import { createRuneService } from './rune-service.js'
import { createSampleService } from './sample-service.js'
import { createSettingsService } from './settings-service.js'
import { createSgpService } from './sgp-service.js'
import { createUpdateService } from './update-service.js'

/**
 * @param {{
 *   userDataDir: string,
 *   openPath: (path: string) => Promise<string>,
 *   capture: () => Promise<import('../vision/capture.js').Frame | null>,
 *   appVersion: string,
 *   isPackaged: boolean,
 *   windowMoving?: () => boolean,
 * }} options
 *   userDataDir: Electron's `app.getPath('userData')`; openPath: Electron's `shell.openPath`;
 *   capture: a picture of the display the game is on; appVersion: Electron's `app.getVersion()`;
 *   windowMoving: whether the app's window is being dragged or resized.
 */
export async function createServices({
  userDataDir,
  openPath,
  capture,
  appVersion,
  isPackaged = false,
  windowMoving = () => false,
}) {
  const store = createSettingsStore({ filePath: join(userDataDir, 'settings.json') })
  await store.load()
  const settings = createSettingsService({ store })

  // The debug log records only while the debug mode setting is on; with it off every call below
  // does nothing.
  const debugLog = createDebugLog({
    dir: join(userDataDir, 'logs'),
    enabled: () => settings.get().debugMode,
  })
  /** Why an automation did or did not act, for the log. @param {string} message @param {unknown} [data] */
  const debug = (message, data) => debugLog.record({ source: 'auto', message, data })
  const tracedFetch = createTracedFetch({ log: debugLog })
  const debugInfo = {
    version: appVersion,
    platform: process.platform,
    electron: process.versions.electron,
  }
  let debugWasOn = settings.get().debugMode
  if (debugWasOn) debugLog.record({ source: 'app', message: 'Debug mode is on', data: debugInfo })
  settings.onChange(() => {
    const on = settings.get().debugMode
    if (on === debugWasOn) return
    debugWasOn = on
    if (on) debugLog.record({ source: 'app', message: 'Debug mode is on', data: debugInfo })
    else debugLog.record({ source: 'app', message: 'Debug mode is off' }, { force: true })
  })

  // Its own cache and rate limiter, so "check for updates" never clears the stats cache.
  const update = createUpdateService({
    client: createUpdateClient({ http: createHttp({ fetchImpl: tracedFetch }) }),
    installer: createInstaller({ isPackaged, execPath: process.execPath, debug }),
    currentVersion: appVersion,
    settings,
    debug,
  })

  const lcu = createLcuClient({
    onTraffic(t) {
      // Image files are not part of the conversation: skipped.
      if (t.raw || !debugLog.isOn()) return
      debugLog.record({
        source: 'lcu',
        level: t.error ? 'warn' : 'info',
        message: `${t.method} ${t.path} -> ${t.status ?? 'no answer'}`,
        data: {
          ms: t.ms,
          request: hideForPath(t.path, t.request),
          response: hideForPath(t.path, t.response),
          error: t.error,
        },
      })
    },
  })
  const connection = new LcuConnection({
    client: lcu,
    // Read the setting on every lookup so a changed install dir applies from the next poll.
    // The configured dir is tried first; the default dirs and process lookup still follow, so a
    // wrong value cannot break detection.
    findCredentials: (options) =>
      findCredentials({ ...options, installDir: settings.get().installDir ?? undefined }),
  })

  const connectionService = createConnectionService({ connection })
  // Everything the League client pushes, and when the connection to it comes and goes.
  connectionService.onEvent(({ uri, eventType, data }) =>
    debugLog.record({
      source: 'lcu-event',
      message: `${eventType} ${uri}`,
      data: hideForPath(uri, data),
    }),
  )
  connectionService.onStatusChange((status) =>
    debugLog.record({ source: 'app', message: `League client connection: ${status}` }),
  )
  // Created before the connection starts, so it sees the first `connected`.
  const clientState = createClientStateService({ connection: connectionService, lcu })
  const champSelect = createChampSelectService({ connection: connectionService, lcu })
  const gameData = createGameDataService({ lcu })
  // A client restart can bring a new patch or language: reload the lists on the next use.
  connectionService.onStatusChange((status) => {
    if (status !== 'connected') gameData.reset()
  })

  const sgp = createSgpService({ lcu, clientState, fetchImpl: tracedFetch })
  const players = createPlayerService({ lcu })
  const stats = createStatsClient({ fetchImpl: tracedFetch })
  const runes = createRuneService({ lcu, gameData, stats, settings })
  const augments = createAugmentService({
    lcu,
    clientState,
    gameData,
    settings,
    capture,
    paused: windowMoving,
    debug,
    reader: createNameReader({ cachePath: join(userDataDir, 'tessdata-4.0.0') }),
  })

  const mayhem = createMayhemService({ stats, gameData, settings })
  const itemSets = createItemSetService({
    lcu,
    gameData,
    stats,
    settings,
    mayhemBuild: async (championId) => {
      const result = await mayhem.getMayhemBuild(championId, 'arammayhem')
      if (!result.ok) throw new Error('No build from arammayhem.com')
      return result.build
    },
  })
  const postGame = createPostGameService({ lcu, clientState })
  createAutoAcceptService({ lcu, clientState, settings, debug })
  createAfterGameService({ lcu, clientState, settings, debug })
  createAutoQueueService({ lcu, clientState, settings, debug })
  // Not traced: it asks every few seconds for the whole game, which would flood the debug log; the
  // advice service tells the log what it asks and gets instead.
  const itemAdvice = createItemAdviceService({
    clientState,
    live: createLiveClient(),
    gameData,
    ai: createGeminiClient({ fetchImpl: tracedFetch }),
    itemMaps: createItemMaps({ fetchImpl: tracedFetch }),
    // Mayhem's build comes from the site the player chose for builds (OP.GG's normal ARAM build if
    // that site fails).
    championBuild: async (request) => {
      const label = (/** @type {string} */ source) =>
        source === 'arammayhem' ? 'arammayhem.com' : 'OP.GG'
      if (request.mode === 'mayhem') {
        let result = await mayhem.getMayhemBuild(request.championId)
        if (!result.ok && settings.get().buildSource === 'arammayhem') {
          result = await mayhem.getMayhemBuild(request.championId, 'opgg')
        }
        return result.ok
          ? { ok: true, build: result.build, source: label(result.source) }
          : { ok: false }
      }
      const result = await mayhem.getChampionBuild(request)
      return result.ok ? { ok: true, build: result.build, source: 'OP.GG' } : { ok: false }
    },
    settings,
    debug,
  })
  const matchRoster = createMatchRosterService({
    champSelect,
    postGame,
    clientState,
    lcu,
    live: traceLive(createLiveClient(), debugLog),
    championNames: () => gameData.names('champion'),
    championAliases: () => gameData.champions(),
    findPlayer: (riotId) => players.lookupPlayer(riotId),
    debug,
  })
  const overlay = createOverlayService({
    augments,
    champSelect,
    mayhem,
    gameData,
    debug,
    // The game's own list of who plays which champion, for when the app started after champion
    // select (restarted mid-game).
    findOwnChampion: async () => {
      try {
        const session = await lcu.get('/lol-gameflow/v1/session')
        const picks = session?.gameData?.playerChampionSelections ?? []
        const puuid = clientState.get().summoner?.puuid
        const mine =
          picks.find((pick) => pick.puuid === puuid) ?? (picks.length === 1 ? picks[0] : null)
        return mine?.championId > 0 ? mine.championId : null
      } catch {
        return null
      }
    },
  })

  return {
    settings,
    debugLog,
    /** Opens the folder with the debug log files (made first if nothing was ever written). */
    async openLogFolder() {
      await mkdir(debugLog.dir, { recursive: true })
      return openPath(debugLog.dir)
    },
    update,
    connection: connectionService,
    clientState,
    champSelect,
    sgp,
    gameData,
    assets: createAssetService({ lcu, gameData }),
    players,
    matchHistory: createMatchHistoryService({ players, sgp, gameData }),
    mayhem,
    overlay,
    itemAdvice,
    postGame,
    matchRoster,
    sample: createSampleService({ debugLog, postGame, matchRoster }),
    itemSets,
    runes,
    rewards: createRewardService({ lcu }),
    bench: createBenchService({ lcu, champSelect }),
    pick: createPickService({ lcu, champSelect }),
    augments,
    buildImport: createBuildImportService({
      lcu,
      champSelect,
      gameData,
      stats,
      settings,
      itemSets,
      runes,
      debug,
    }),
    replays: createReplayService({ lcu, connection: connectionService, openPath }),
  }
}

/**
 * The game's own local API, with each call told to the debug log (while it is on). It answers only
 * while a game runs, so most calls outside one are refusals; they are recorded like any other.
 *
 * @param {import('../live/client.js').LiveClient} live
 * @param {import('../debug/logger.js').DebugLog} log
 * @returns {import('../live/client.js').LiveClient}
 */
function traceLive(live, log) {
  return {
    async get(path) {
      const started = Date.now()
      try {
        const response = await live.get(path)
        log.record({
          source: 'remote',
          message: `GET ${path} (game) -> ok`,
          data: { ms: Date.now() - started, response },
        })
        return response
      } catch (error) {
        log.record({
          source: 'remote',
          message: `GET ${path} (game) failed`,
          data: { ms: Date.now() - started, error: /** @type {Error} */ (error)?.message },
        })
        throw error
      }
    },
  }
}

/** @typedef {Awaited<ReturnType<typeof createServices>>} Services */
