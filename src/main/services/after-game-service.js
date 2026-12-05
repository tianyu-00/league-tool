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
// The client can go from `PreEndOfGame` straight to the lobby without an `EndOfGame` (seen in a real
// game, 2026-12-04), so going back is possible from either.
const BACK_PHASES = new Set(['PreEndOfGame', 'EndOfGame'])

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
 *   debug?: (message: string, data?: unknown) => void,
 * }} deps
 */
export function createAfterGameService({
  lcu,
  clientState,
  settings,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  random = Math.random,
  log = (message) => console.warn(message),
  debug = () => {},
}) {
  const phase = () => clientState.get().phase

  // ---- honor ----
  let voting = false
  // The votes were given (or there is nobody left to honor): once per game.
  let voted = false

  /**
   * Teammates that are people and not honored yet, in random order.
   *
   * @param {any} ballot
   * @returns {{ puuid: string }[]}
   */
  function candidates(ballot) {
    const honored = new Set(
      Array.isArray(ballot?.honoredPlayers)
        ? ballot.honoredPlayers.map((h) => h?.recipientPuuid)
        : [],
    )
    const list = Array.isArray(ballot?.eligibleAllies)
      ? ballot.eligibleAllies.filter(
          (p) => p && !p.botPlayer && typeof p.puuid === 'string' && !honored.has(p.puuid),
        )
      : []
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[list[i], list[j]] = [list[j], list[i]]
    }
    return list
  }

  const wantsVote = () => settings.get().autoHonor && VOTE_PHASES.has(phase() ?? '') && !voted

  async function honor() {
    if (voting) return
    voting = true
    debug('Honor: looking for the ballot', { phase: phase() })
    try {
      let waited = false
      for (let poll = 0; poll < MAX_POLLS && wantsVote(); poll++) {
        try {
          const ballot = await lcu.get(BALLOT_URI)
          const given = Array.isArray(ballot?.honoredPlayers) ? ballot.honoredPlayers.length : 0
          const votes = ballot?.votePool?.votes ?? 0
          // The ballot is there once it has a game and teammates.
          if (ballot?.gameId > 0 && votes > 0 && ballot.eligibleAllies?.length > 0) {
            // The player's delay, once the ballot is there; then the ballot is read again.
            const delay = settings.get().autoHonorDelay
            if (!waited && delay > 0) {
              waited = true
              await wait(delay * 1000)
              continue
            }
            // Every vote the client gave, each to a different teammate.
            const chosen = candidates(ballot).slice(0, Math.max(0, votes - given))
            debug('Honor: the ballot is open', {
              votes,
              alreadyGiven: given,
              teammates: ballot.eligibleAllies.length,
              chosen: chosen.map((ally) => ally.puuid),
              honorType: settings.get().autoHonorType,
            })
            for (const ally of chosen) {
              await lcu.post(HONOR_URI, {
                recipientPuuid: ally.puuid,
                honorType: settings.get().autoHonorType,
              })
            }
            voted = true
            debug('Honor: done')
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
      // A moment to look at the result first (and for the post-game summary to load).
      await wait(settings.get().autoPlayAgainDelay * 1000)
      // The honor vote comes first: wait while it is still being given (at most the vote's time).
      if (voting) debug('Back to the lobby: waiting for the honor vote first')
      while (voting) await wait(POLL_MS)
      if (!settings.get().autoPlayAgain || !BACK_PHASES.has(phase() ?? '')) {
        debug('Back to the lobby: not going back (turned off, or the screen changed)', {
          phase: phase(),
        })
        return
      }
      returned = true
      debug('Back to the lobby: going back', { phase: phase() })
      await lcu.post(PLAY_AGAIN_URI)
    } catch (error) {
      log(`Could not go back to the lobby: ${/** @type {Error} */ (error)?.message ?? error}`)
    } finally {
      returning = false
    }
  }

  function evaluate() {
    if (!VOTE_PHASES.has(phase() ?? '')) voted = false
    if (!BACK_PHASES.has(phase() ?? '')) returned = false
    if (wantsVote()) void honor()
    if (settings.get().autoPlayAgain && BACK_PHASES.has(phase() ?? '') && !returned)
      void playAgain()
  }
  clientState.onChange(evaluate)
  settings.onChange(evaluate)
  evaluate()

  return { /** For tests: look now. */ evaluate }
}

/** @typedef {ReturnType<typeof createAfterGameService>} AfterGameService */
