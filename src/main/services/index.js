// Service layer: the only place that combines LCU + SGP and the only API the
// IPC handlers use. Add services here as features land.
import { join } from 'node:path'
import { createLiveClient } from '../live/client.js'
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
import { createMatchHistoryService } from './match-history-service.js'
import { createItemSetService } from './item-set-service.js'
import { createBenchService } from './bench-service.js'
import { createBuildImportService } from './build-import-service.js'
import { createMayhemService } from './mayhem-service.js'
import { createOverlayService } from './overlay-service.js'
import { createPlayerService } from './player-service.js'
import { createReplayService } from './replay-service.js'
import { createMatchRosterService } from './match-roster-service.js'
import { createPostGameService } from './post-game-service.js'
import { createPickService } from './pick-service.js'
import { createRewardService } from './reward-service.js'
import { createRuneService } from './rune-service.js'
import { createSettingsService } from './settings-service.js'
import { createSgpService } from './sgp-service.js'
import { createUpdateService } from './update-service.js'

/**
 * @param {{
 *   userDataDir: string,
 *   openPath: (path: string) => Promise<string>,
 *   capture: () => Promise<import('../vision/capture.js').Frame | null>,
 *   appVersion: string,
 * }} options
 *   userDataDir: Electron's `app.getPath('userData')`; openPath: Electron's `shell.openPath`;
 *   capture: a picture of the display the game is on; appVersion: Electron's `app.getVersion()`.
 */
export async function createServices({ userDataDir, openPath, capture, appVersion }) {
  const store = createSettingsStore({ filePath: join(userDataDir, 'settings.json') })
  await store.load()
  const settings = createSettingsService({ store })

  // Its own cache and rate limiter, so "check for updates" never clears the stats cache.
  const update = createUpdateService({
    client: createUpdateClient({ http: createHttp() }),
    currentVersion: appVersion,
    settings,
  })

  const lcu = createLcuClient()
  const connection = new LcuConnection({
    client: lcu,
    // Read the setting on every lookup so a changed install dir applies from the next poll.
    // The configured dir is tried first; the default dirs and process lookup still follow, so a
    // wrong value cannot break detection.
    findCredentials: (options) =>
      findCredentials({ ...options, installDir: settings.get().installDir ?? undefined }),
  })

  const connectionService = createConnectionService({ connection })
  // Created before the connection starts, so it sees the first `connected`.
  const clientState = createClientStateService({ connection: connectionService, lcu })
  const champSelect = createChampSelectService({ connection: connectionService, lcu })
  const gameData = createGameDataService({ lcu })
  // A client restart can bring a new patch or language: reload the lists on the next use.
  connectionService.onStatusChange((status) => {
    if (status !== 'connected') gameData.reset()
  })

  const sgp = createSgpService({ lcu, clientState })
  const players = createPlayerService({ lcu })
  const stats = createStatsClient()
  const itemSets = createItemSetService({ lcu, gameData, stats, settings })
  const runes = createRuneService({ lcu, gameData, stats, settings })
  const augments = createAugmentService({
    lcu,
    clientState,
    gameData,
    settings,
    capture,
    reader: createNameReader({ cachePath: join(userDataDir, 'tessdata-4.0.0') }),
  })

  const mayhem = createMayhemService({ stats, gameData })
  const postGame = createPostGameService({ lcu, clientState })
  createAutoAcceptService({ lcu, clientState, settings })
  createAfterGameService({ lcu, clientState, settings })
  createAutoQueueService({ lcu, clientState, settings })
  const matchRoster = createMatchRosterService({
    champSelect,
    postGame,
    clientState,
    lcu,
    live: createLiveClient(),
    championNames: () => gameData.names('champion'),
    championAliases: () => gameData.champions(),
    findPlayer: (riotId) => players.lookupPlayer(riotId),
  })
  const overlay = createOverlayService({ augments, champSelect, mayhem, gameData })

  return {
    settings,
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
    postGame,
    matchRoster,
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
    }),
    replays: createReplayService({ lcu, connection: connectionService, openPath }),
  }
}

/** @typedef {Awaited<ReturnType<typeof createServices>>} Services */
