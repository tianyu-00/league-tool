/** @typedef {import('./champ-select-service.js').ChampSelectService} ChampSelectService */
/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */

/**
 * @template T
 * @typedef {({ ok: true } & T) | { ok: false, error: { code: string, message: string } }} Result
 */

const SESSION_URI = '/lol-champ-select/v1/session'

const fail = (/** @type {string} */ code, /** @type {string} */ message) => ({
  ok: /** @type {const} */ (false),
  error: { code, message },
})

/**
 * Chooses the player's champion from the few the client offers at the start of an ARAM or ARAM:
 * Mayhem champion select: the click on one of its cards (the player's own pick action, locked in
 * with that champion). Only when the player asks (a button), and only a champion that is on offer.
 *
 * @param {{
 *   lcu: Pick<LcuClient, 'get' | 'patch'>,
 *   champSelect: Pick<ChampSelectService, 'get'>,
 * }} deps
 */
export function createPickService({ lcu, champSelect }) {
  return {
    /**
     * @param {unknown} championId
     * @returns {Promise<Result<{}>>}
     */
    async pick(championId) {
      if (!Number.isInteger(championId) || /** @type {number} */ (championId) < 1) {
        return fail('INVALID_INPUT', 'Invalid champion.')
      }
      const state = champSelect.get()
      if (!state.active || !state.pickPending) {
        return fail('NOT_PICKING', 'There is no champion to choose right now.')
      }
      if (!state.choices.includes(/** @type {number} */ (championId))) {
        return fail('NOT_OFFERED', 'That champion is not on offer.')
      }
      try {
        // The player's own pick action, found in the client's session (not taken from the page).
        const session = await lcu.get(SESSION_URI)
        const mine = (Array.isArray(session?.actions) ? session.actions.flat() : []).find(
          (/** @type {any} */ a) =>
            a?.actorCellId === session.localPlayerCellId &&
            a?.type === 'pick' &&
            a?.isInProgress &&
            !a?.completed,
        )
        if (!Number.isInteger(mine?.id)) {
          return fail('NOT_PICKING', 'There is no champion to choose right now.')
        }
        await lcu.patch(`${SESSION_URI}/actions/${mine.id}`, { championId, completed: true })
        return { ok: true }
      } catch {
        return fail('FAILED', 'The League client did not accept that champion.')
      }
    },
  }
}

/** @typedef {ReturnType<typeof createPickService>} PickService */
