/** @typedef {import('./champ-select-service.js').ChampSelectService} ChampSelectService */
/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */

/**
 * @template T
 * @typedef {({ ok: true } & T) | { ok: false, error: { code: string, message: string } }} Result
 */

const SWAP_URI = '/lol-champ-select/v1/session/bench/swap'
// The champion select is over once the game is starting.
const CLOSED_PHASES = new Set(['GAME_STARTING'])

const fail = (/** @type {string} */ code, /** @type {string} */ message) => ({
  ok: /** @type {const} */ (false),
  error: { code, message },
})

/**
 * Swaps the player's champion with one on the bench (ARAM, ARAM: Mayhem): the same click as on the
 * client's own bench. Only when the player asks (a button); nothing swaps by itself.
 *
 * @param {{
 *   lcu: Pick<LcuClient, 'post'>,
 *   champSelect: Pick<ChampSelectService, 'get'>,
 * }} deps
 */
export function createBenchService({ lcu, champSelect }) {
  return {
    /**
     * @param {unknown} championId
     * @returns {Promise<Result<{}>>}
     */
    async swap(championId) {
      if (!Number.isInteger(championId) || /** @type {number} */ (championId) < 1) {
        return fail('INVALID_INPUT', 'Invalid champion.')
      }
      const state = champSelect.get()
      if (!state.active || !state.benchEnabled) {
        return fail('NOT_IN_CHAMP_SELECT', 'There is no bench to swap with right now.')
      }
      if (state.phase && CLOSED_PHASES.has(state.phase)) {
        return fail('TOO_LATE', 'The champion select is over.')
      }
      // The bench changes all the time (others swap too): only a champion that is on it now.
      if (!state.bench.includes(/** @type {number} */ (championId))) {
        return fail('NOT_ON_BENCH', 'That champion is not on the bench any more.')
      }
      try {
        await lcu.post(`${SWAP_URI}/${championId}`)
        return { ok: true }
      } catch {
        return fail('FAILED', 'The League client did not accept the swap.')
      }
    },
  }
}

/** @typedef {ReturnType<typeof createBenchService>} BenchService */
