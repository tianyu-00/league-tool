/** @typedef {import('./client-state-service.js').ClientStateService} ClientStateService */
/** @typedef {import('./settings-service.js').SettingsService} SettingsService */
/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */

const READY_CHECK_URI = '/lol-matchmaking/v1/ready-check'
const ACCEPT_URI = `${READY_CHECK_URI}/accept`
// A ready check lasts about 12 seconds; look often at first, and give up after a while.
const POLL_MS = 400
const MAX_POLLS = 60

/**
 * Accepts the match when one is found ("Match found"), if the player turned that on. It does only
 * that: the same click the player would make on the ready check, once per ready check, and nothing
 * in the game itself or anywhere else (it never declines, never queues, never picks).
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
export function createAutoAcceptService({
  lcu,
  clientState,
  settings,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  log = (message) => console.warn(message),
  debug = () => {},
}) {
  // One loop per ready check: the phase `ReadyCheck` lasts as long as the check does.
  let running = false
  // The check already answered, so a change of setting or state does not answer it twice.
  let answered = false
  // The setting being off was already noted for this ready check.
  let notedOff = false

  const active = () =>
    settings.get().autoAcceptMatch && clientState.get().phase === 'ReadyCheck' && !answered

  async function accept() {
    if (running) return
    running = true
    try {
      // The player may want a moment before the match is accepted (they can answer it themselves).
      const delay = settings.get().autoAcceptDelay
      debug('Ready check: will accept', { delaySeconds: delay })
      if (delay > 0) await wait(delay * 1000)
      for (let poll = 0; poll < MAX_POLLS && active(); poll++) {
        try {
          const check = await lcu.get(READY_CHECK_URI)
          // Only a check that is open and that the player has not answered themselves.
          if (check?.state === 'InProgress' && check?.playerResponse === 'None') {
            await lcu.post(ACCEPT_URI)
            debug('Ready check: accepted the match', { check })
            answered = true
            return
          }
          // They answered it (or it ended): nothing more to do for this check.
          if (check?.playerResponse && check.playerResponse !== 'None') {
            debug('Ready check: already answered, nothing to do', { check })
            answered = true
            return
          }
        } catch (error) {
          // 404: not (yet) in a ready check. Anything else is tried again on the next poll.
          const status = /** @type {{ status?: number }} */ (error)?.status
          if (status !== 404)
            log(`Could not accept the match: ${/** @type {Error} */ (error)?.message ?? error}`)
        }
        await wait(POLL_MS)
      }
    } finally {
      running = false
    }
  }

  function evaluate() {
    if (clientState.get().phase !== 'ReadyCheck') {
      answered = false
      notedOff = false
    } else if (!settings.get().autoAcceptMatch && !notedOff) {
      notedOff = true
      debug('Ready check seen, but "Accept the match" is off: not accepting')
    }
    if (active()) void accept()
  }
  clientState.onChange(evaluate)
  settings.onChange(evaluate)
  evaluate()

  return { /** For tests: look now. */ evaluate }
}

/** @typedef {ReturnType<typeof createAutoAcceptService>} AutoAcceptService */
