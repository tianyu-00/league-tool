/** @typedef {import('./client-state-service.js').ClientStateService} ClientStateService */
/** @typedef {import('./settings-service.js').SettingsService} SettingsService */
/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */

const LOBBY_URI = '/lol-lobby/v2/lobby'
const SEARCH_URI = '/lol-lobby/v2/lobby/matchmaking/search'
// A lobby counts as "after a game" when it follows one of these phases.
const AFTER_GAME = new Set(['WaitingForStats', 'PreEndOfGame', 'EndOfGame'])

/**
 * Starts the next match for the player who turned that on: the "Find match" click, once, in the
 * lobby they are back in after a game. It acts only in the lobby; it never starts a queue in a
 * lobby the player opened themselves, never when they are not the leader or the client says the
 * queue cannot start. It starts one queue per lobby, so it never queues twice in a row.
 *
 * @param {{
 *   lcu: Pick<LcuClient, 'get' | 'post'>,
 *   clientState: Pick<ClientStateService, 'get' | 'onChange'>,
 *   settings: Pick<SettingsService, 'get' | 'onChange'>,
 *   wait?: (ms: number) => Promise<void>,
 *   log?: (message: string) => void,
 *   debug?: (message: string, data?: unknown) => void,
 * }} deps
 */
export function createAutoQueueService({
  lcu,
  clientState,
  settings,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  log = (message) => console.warn(message),
  debug = () => {},
}) {
  const phase = () => clientState.get().phase
  // The phase before the current one, to tell a lobby after a game from any other lobby.
  /** @type {string | null} */
  let previous = phase()
  // A lobby after a game is waiting for its one start.
  let armed = false
  let starting = false
  async function start() {
    if (starting) return
    starting = true
    try {
      debug('Start the next match: back in the lobby after a game, waiting', {
        delaySeconds: settings.get().autoStartDelay,
      })
      await wait(settings.get().autoStartDelay * 1000)
      if (!settings.get().autoStartMatch || !armed || phase() !== 'Lobby') {
        debug('Start the next match: not starting (turned off, or left the lobby)', {
          phase: phase(),
        })
        return
      }
      const lobby = await lcu.get(LOBBY_URI)
      // Only a member the client lets start (the leader), and only when the client allows the
      // lobby to start (a queue is chosen, no restriction such as a queue penalty).
      const member = lobby?.localMember
      const mayStart = member?.allowedStartActivity ?? member?.isLeader
      debug('Start the next match: the lobby', {
        canStartActivity: lobby?.canStartActivity,
        mayStart,
        queueId: lobby?.gameConfig?.queueId,
        restrictions: lobby?.restrictions,
      })
      if (!mayStart || lobby?.canStartActivity !== true) {
        armed = false
        log('Not starting the match: the lobby cannot start a queue right now.')
        return
      }
      armed = false
      debug('Start the next match: starting the queue')
      await lcu.post(SEARCH_URI)
    } catch (error) {
      armed = false
      log(`Could not start the match: ${/** @type {Error} */ (error)?.message ?? error}`)
    } finally {
      starting = false
    }
  }

  function evaluate() {
    const now = phase()
    const on = settings.get().autoStartMatch
    if (now !== previous) {
      if (now === 'Lobby' && previous !== null && AFTER_GAME.has(previous)) armed = true
      else if (now !== 'Lobby') armed = false
      previous = now
    }
    if (!on) armed = false
    if (armed && on) void start()
  }
  clientState.onChange(evaluate)
  settings.onChange(evaluate)

  return { /** For tests: look now. */ evaluate }
}

/** @typedef {ReturnType<typeof createAutoQueueService>} AutoQueueService */
