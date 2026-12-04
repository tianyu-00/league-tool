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
 * queue cannot start, and it stops after the number of games in a row the player allowed, so it
 * cannot play on for good. Switching it off and on again starts the count over.
 *
 * @param {{
 *   lcu: Pick<LcuClient, 'get' | 'post'>,
 *   clientState: Pick<ClientStateService, 'get' | 'onChange'>,
 *   settings: Pick<SettingsService, 'get' | 'onChange'>,
 *   wait?: (ms: number) => Promise<void>,
 *   log?: (message: string) => void,
 * }} deps
 */
export function createAutoQueueService({
  lcu,
  clientState,
  settings,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  log = (message) => console.warn(message),
}) {
  const phase = () => clientState.get().phase
  // The phase before the current one, to tell a lobby after a game from any other lobby.
  /** @type {string | null} */
  let previous = phase()
  // A lobby after a game is waiting for its one start.
  let armed = false
  let starting = false
  // Games started by this feature since it was switched on.
  let started = 0
  let wasOn = settings.get().autoStartMatch

  async function start() {
    if (starting) return
    starting = true
    try {
      await wait(settings.get().autoStartDelay * 1000)
      const { autoStartMatch, autoStartLimit } = settings.get()
      if (!autoStartMatch || !armed || phase() !== 'Lobby') return
      if (started >= autoStartLimit) {
        armed = false
        log(`Not starting another match: ${autoStartLimit} in a row were started automatically.`)
        return
      }
      const lobby = await lcu.get(LOBBY_URI)
      // Only a member the client lets start (the leader), and only when the client allows the
      // lobby to start (a queue is chosen, no restriction such as a queue penalty).
      const member = lobby?.localMember
      const mayStart = member?.allowedStartActivity ?? member?.isLeader
      if (!mayStart || lobby?.canStartActivity !== true) {
        armed = false
        log('Not starting the match: the lobby cannot start a queue right now.')
        return
      }
      armed = false
      started++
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
    if (on && !wasOn) started = 0 // switched on again: a fresh count
    wasOn = on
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
