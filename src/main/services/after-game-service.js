/** @typedef {import('./client-state-service.js').ClientStateService} ClientStateService */
/** @typedef {import('./settings-service.js').SettingsService} SettingsService */
/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */

const BALLOT_URI = '/lol-honor-v2/v1/ballot'
// The vote the current client uses (its ballot shows votes as `{ recipientPuuid, honorType }`).
const HONOR_URI = '/lol-honor/v1/honor'
const PLAY_AGAIN_URI = '/lol-lobby/v2/play-again'
// The app gives the honor vote 10 seconds to show up (the client keeps it open for about 40).
const POLL_MS = 1000
const MAX_POLLS = 10
// Phases in which the honor ballot can be there; the stats screen comes after it.
const VOTE_PHASES = new Set(['WaitingForStats', 'PreEndOfGame', 'EndOfGame'])

/**
 * The two after-game clicks, for the player who turned them on: honoring one of their teammates
 * (the vote the client offers after the game) and going back to the lobby (the "Play again"
 * button). Both happen on the client's own screens after the game has ended; nothing is done in the
 * game itself, and it never queues.
 *
 * @param {{
 *   lcu: Pick<LcuClient, 'get' | 'post'>,
 *   clientState: Pick<ClientStateService, 'get' | 'onChange'>,
 *   settings: Pick<SettingsService, 'get' | 'onChange'>,
 *   wait?: (ms: number) => Promise<void>,
 *   random?: () => number,
 *   log?: (message: string) => void,
 * }} deps
 */
export function createAfterGameService({
  lcu,
  clientState,
  settings,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  random = Math.random,
  log = (message) => console.warn(message),
}) {
  const phase = () => clientState.get().phase

  // ---- honor ----
  let voting = false
  // The ballot was answered (or has nobody to honor): once per game.
  let voted = false

  /**
   * One teammate: any of the eligible allies that is a person, picked at random.
   *
   * @param {any} ballot
   */
  function pickAlly(ballot) {
    const allies = Array.isArray(ballot?.eligibleAllies)
      ? ballot.eligibleAllies.filter((p) => p && !p.botPlayer && typeof p.puuid === 'string')
      : []
    return allies.length ? allies[Math.floor(random() * allies.length)] : null
  }

  const wantsVote = () => settings.get().autoHonor && VOTE_PHASES.has(phase() ?? '') && !voted

  async function honor() {
    if (voting) return
    voting = true
    try {
      for (let poll = 0; poll < MAX_POLLS && wantsVote(); poll++) {
        try {
          const ballot = await lcu.get(BALLOT_URI)
          if (Array.isArray(ballot?.honoredPlayers) && ballot.honoredPlayers.length > 0) {
            voted = true // already answered, in the client
            return
          }
          const ally = ballot?.gameId > 0 && ballot?.votePool?.votes > 0 ? pickAlly(ballot) : null
          if (ally) {
            await lcu.post(HONOR_URI, {
              recipientPuuid: ally.puuid,
              honorType: settings.get().autoHonorType,
            })
            voted = true
            return
          }
        } catch (error) {
          log(`Could not honor a teammate: ${/** @type {Error} */ (error)?.message ?? error}`)
        }
        await wait(POLL_MS)
      }
    } finally {
      voting = false
    }
  }

  // ---- back to the lobby ----
  let returning = false
  // Done for this stats screen.
  let returned = false

  async function playAgain() {
    if (returning) return
    returning = true
    try {
      // A moment to look at the stats first (and for the post-game summary to load).
      await wait(settings.get().autoPlayAgainDelay * 1000)
      // The honor vote comes first: wait while it is still being given (at most the vote's time).
      while (voting) await wait(POLL_MS)
      if (!settings.get().autoPlayAgain || phase() !== 'EndOfGame') return
      returned = true
      await lcu.post(PLAY_AGAIN_URI)
    } catch (error) {
      log(`Could not go back to the lobby: ${/** @type {Error} */ (error)?.message ?? error}`)
    } finally {
      returning = false
    }
  }

  function evaluate() {
    if (!VOTE_PHASES.has(phase() ?? '')) voted = false
    if (phase() !== 'EndOfGame') returned = false
    if (wantsVote()) void honor()
    if (settings.get().autoPlayAgain && phase() === 'EndOfGame' && !returned) void playAgain()
  }
  clientState.onChange(evaluate)
  settings.onChange(evaluate)
  evaluate()

  return { /** For tests: look now. */ evaluate }
}

/** @typedef {ReturnType<typeof createAfterGameService>} AfterGameService */
