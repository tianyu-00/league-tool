import { EventEmitter } from 'node:events'
import { StatsError } from '../stats/errors.js'
import { isNewer } from '../update/version.js'

/** @typedef {import('../update/client.js').UpdateClient} UpdateClient */
/** @typedef {import('./settings-service.js').SettingsService} SettingsService */

/**
 * What the update check knows. `status`: `idle` before the first check, `checking`, `ready` (the
 * answer is in `latest`/`available`/`none`) or `failed` (`error` says why, in words for the player).
 *
 * @typedef {Object} UpdateState
 * @property {'idle' | 'checking' | 'ready' | 'failed'} status
 * @property {string} current  The version that is running.
 * @property {{ version: string, url: string, name: string | null, publishedAt: string | null } | null} latest
 *   The newest release, once one was read.
 * @property {boolean} available  `latest` is newer than `current`.
 * @property {boolean} none  The repository has no release to read (it may be private).
 * @property {number | null} checkedAt  When the answer was read (ms).
 * @property {string | null} error
 * @property {boolean} canInstall  This copy can download and install the update itself.
 * @property {{ status: 'idle' | 'downloading' | 'ready' | 'failed', percent: number, error: string | null }} install
 *   The download of the new version: `ready` once it can be installed with a restart.
 */

/** @param {unknown} error */
function describe(error) {
  if (error instanceof StatsError) {
    if (error.code === 'RATE_LIMITED')
      return 'GitHub is limiting requests. Try again in a few minutes.'
    if (error.code === 'NETWORK' || error.code === 'TIMEOUT') return 'Could not reach GitHub.'
    if (error.code === 'INVALID_RESPONSE') return 'GitHub sent an answer the app could not use.'
  }
  return 'The update check failed.'
}

/**
 * Looks for a newer version of the app: on request, and once shortly after the app starts when the
 * player has not turned that off. The check only reads. Nothing is downloaded until the player asks
 * (`download()`), and nothing is installed until they restart (`install()`); a copy that cannot
 * update itself (portable, development) gets a link to the release page instead.
 *
 * @param {{
 *   client: Pick<UpdateClient, 'latest' | 'forget'>,
 *   installer?: import('../update/installer.js').Installer,
 *   currentVersion: string,
 *   settings: Pick<SettingsService, 'get'>,
 *   now?: () => number,
 *   schedule?: (fn: () => void, ms: number) => unknown,
 *   startDelayMs?: number,
 *   log?: (message: string) => void,
 *   debug?: (message: string, data?: unknown) => void,
 * }} deps
 */
export function createUpdateService({
  client,
  installer = {
    supported: false,
    download: async () => {},
    install: () => {},
  },
  currentVersion,
  settings,
  now = Date.now,
  schedule = setTimeout,
  startDelayMs = 5000,
  log = (message) => console.warn(message),
  debug = () => {},
}) {
  const emitter = new EventEmitter()
  /** @type {UpdateState} */
  let state = {
    status: 'idle',
    current: currentVersion,
    latest: null,
    available: false,
    none: false,
    checkedAt: null,
    error: null,
    canInstall: installer.supported,
    install: { status: 'idle', percent: 0, error: null },
  }
  /** @type {Promise<UpdateState> | null} */
  let running = null
  let downloading = false

  /** @param {Partial<UpdateState>} patch */
  function set(patch) {
    state = { ...state, ...patch }
    emitter.emit('change', state)
  }

  async function run() {
    set({ status: 'checking', error: null })
    debug('Update check: asking GitHub for the latest release', { running: currentVersion })
    try {
      const found = await client.latest()
      debug('Update check: GitHub answered', found)
      if (found.kind === 'none') {
        set({ status: 'ready', latest: null, available: false, none: true, checkedAt: now() })
      } else {
        set({
          status: 'ready',
          latest: {
            version: found.version,
            url: found.url,
            name: found.name,
            publishedAt: found.publishedAt,
          },
          available: isNewer(found.version, currentVersion),
          none: false,
          checkedAt: now(),
        })
      }
    } catch (error) {
      log(`Update check failed: ${/** @type {Error} */ (error)?.message ?? error}`)
      set({ status: 'failed', error: describe(error) })
    }
    return state
  }

  return {
    /** @returns {UpdateState} */
    get: () => state,

    /**
     * @param {(state: UpdateState) => void} listener
     * @returns {() => void} unsubscribe
     */
    onChange(listener) {
      emitter.on('change', listener)
      return () => emitter.off('change', listener)
    },

    /**
     * Asks GitHub now (not from the last answer). A check already running is shared.
     *
     * @returns {Promise<UpdateState>}
     */
    check() {
      if (running) return running
      client.forget()
      running = run().finally(() => {
        running = null
      })
      return running
    },

    /** Downloads the newer version in the background; `install.status` follows it. */
    async download() {
      if (!installer.supported || !state.available || downloading) return state
      if (state.install.status === 'ready') return state
      downloading = true
      set({ install: { status: 'downloading', percent: 0, error: null } })
      try {
        await installer.download((percent) => {
          set({ install: { status: 'downloading', percent: Math.round(percent), error: null } })
        })
        set({ install: { status: 'ready', percent: 100, error: null } })
      } catch (error) {
        log(`Update download failed: ${/** @type {Error} */ (error)?.message ?? error}`)
        set({
          install: {
            status: 'failed',
            percent: 0,
            error: 'The update could not be downloaded. Try again, or download it from GitHub.',
          },
        })
      } finally {
        downloading = false
      }
      return state
    },

    /** Closes the app and installs the downloaded version; it starts again by itself. */
    install() {
      if (state.install.status === 'ready') installer.install()
    },

    /** Checks shortly after the app starts, unless the player turned that off. */
    start() {
      schedule(() => {
        if (settings.get().checkUpdatesOnStart) void this.check()
      }, startDelayMs)
    },
  }
}

/** @typedef {ReturnType<typeof createUpdateService>} UpdateService */
