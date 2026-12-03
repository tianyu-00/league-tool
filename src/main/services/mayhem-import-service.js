import { MAYHEM_GAME_MODE } from './mayhem-service.js'

/** @typedef {import('./champ-select-service.js').ChampSelectService} ChampSelectService */
/** @typedef {import('./champ-select-service.js').ChampSelectState} ChampSelectState */
/** @typedef {import('./game-data-service.js').GameDataService} GameDataService */
/** @typedef {import('./settings-service.js').SettingsService} SettingsService */
/** @typedef {import('../stats/index.js').StatsClient} StatsClient */
/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */

/**
 * Every operation resolves to data the renderer can show; it never throws across IPC.
 *
 * @template T
 * @typedef {({ ok: true } & T) | { ok: false, error: { code: string, message: string } }} Result
 */

const MY_SELECTION = '/lol-champ-select/v1/session/my-selection'
const FLASH = 4
// The spells can no longer be changed once the game is starting.
const CLOSED_PHASES = new Set(['GAME_STARTING'])

const fail = (/** @type {string} */ code, /** @type {string} */ message) => ({
  ok: /** @type {const} */ (false),
  error: { code, message },
})

/**
 * Which key each spell goes on. A recommendation is a pair without a key order. Flash goes where
 * the player asked (`D`: the first slot, `F`: the second) or, with `keep`, stays on the key they
 * already have it on (F when they do not have it); moving it by surprise would be unpleasant in
 * a game. Another spell takes the other key. A pair without Flash keeps the player's own order
 * when they already have both spells, else the order given.
 *
 * @param {[number, number]} pair
 * @param {{ spell1Id?: number, spell2Id?: number } | null} current  The player's spells now.
 * @param {'keep' | 'D' | 'F'} [flashKey]
 * @returns {{ spell1Id: number, spell2Id: number }}
 */
export function placeSpells([a, b], current, flashKey = 'keep') {
  if (a !== FLASH && b !== FLASH) {
    const has =
      current?.spell1Id !== undefined &&
      current.spell2Id !== undefined &&
      [current.spell1Id, current.spell2Id].sort().join() === [a, b].sort().join()
    return has
      ? {
          spell1Id: /** @type {number} */ (current?.spell1Id),
          spell2Id: /** @type {number} */ (current?.spell2Id),
        }
      : { spell1Id: a, spell2Id: b }
  }
  const other = a === FLASH ? b : a
  const onFirst = flashKey === 'D' || (flashKey === 'keep' && current?.spell1Id === FLASH)
  return onFirst ? { spell1Id: FLASH, spell2Id: other } : { spell1Id: other, spell2Id: FLASH }
}

/**
 * Imports for ARAM: Mayhem champion select: setting the player's summoner spells to the most played
 * pair, on request (a button) or, when the player turned the setting on, by itself whenever their
 * champion changes. Only the spells the client allows in Mayhem are used (normal ARAM data can
 * recommend Exhaust, which Mayhem does not have). It acts only during a Mayhem champion select,
 * through the same client call its own spell picker uses; nothing happens in the game.
 *
 * @param {{
 *   lcu: Pick<LcuClient, 'get' | 'patch'>,
 *   champSelect: Pick<ChampSelectService, 'get' | 'onChange'>,
 *   gameData: Pick<GameDataService, 'spellsForMode'>,
 *   stats: Pick<StatsClient, 'opgg'>,
 *   settings: Pick<SettingsService, 'get' | 'onChange'>,
 *   itemSets?: Pick<import('./item-set-service.js').ItemSetService, 'importItemSet'>,
 *   log?: (message: string) => void,
 * }} deps
 */
export function createMayhemImportService({
  lcu,
  champSelect,
  gameData,
  stats,
  settings,
  itemSets,
  log = (message) => console.warn(message),
}) {
  const allowedSpells = async () => new Set(await gameData.spellsForMode(MAYHEM_GAME_MODE))

  /**
   * @param {[number, number]} pair
   * @returns {Promise<Result<{ changed: boolean }>>}
   */
  async function apply(pair) {
    const state = champSelect.get()
    if (!state.active || !state.mayhem) {
      return fail(
        'NOT_IN_CHAMP_SELECT',
        'Spells can only be set in an ARAM: Mayhem champion select.',
      )
    }
    if (state.phase && CLOSED_PHASES.has(state.phase)) {
      return fail('TOO_LATE', 'The champion select is over.')
    }
    const allowed = await allowedSpells()
    if (allowed.size === 0)
      return fail('UNAVAILABLE', "The League client's spell list is not available.")
    if (!pair.every((id) => allowed.has(id))) {
      return fail('INVALID_INPUT', 'Those summoner spells cannot be used in ARAM: Mayhem.')
    }
    try {
      const current = await lcu.get(MY_SELECTION).catch(() => null)
      const next = placeSpells(pair, current, settings.get().flashKey)
      if (current?.spell1Id === next.spell1Id && current.spell2Id === next.spell2Id) {
        return { ok: true, changed: false } // already exactly this, on these keys
      }
      await lcu.patch(MY_SELECTION, next)
      return { ok: true, changed: true }
    } catch {
      return fail('FAILED', 'The League client did not accept those summoner spells.')
    }
  }

  // The champion already handled in this champion select: each champion is set once, and a swap
  // to another champion (or back) sets again.
  /** @type {number | null} */
  let handled = null
  /** @type {number | null} */
  let handledItems = null

  /** @param {number} championId */
  async function autoApply(championId) {
    const [build, allowed] = await Promise.all([stats.opgg.getBuild(championId), allowedSpells()])
    const best = build.summonerSpells.find(
      (option) => option.ids.length === 2 && option.ids.every((id) => allowed.has(id)),
    )
    if (!best) return
    // The champion may have changed while the build loaded.
    if (champSelect.get().championId !== championId) return
    const result = await apply(/** @type {[number, number]} */ (best.ids))
    if (!result.ok) log(`Could not set the recommended summoner spells: ${result.error.message}`)
  }

  /** @param {ChampSelectState} state */
  function maybeAuto(state) {
    if (!state.active || !state.mayhem) {
      handled = null
      handledItems = null
      return
    }
    if (state.championId === null) return
    if (state.phase && CLOSED_PHASES.has(state.phase)) return
    const { mayhemAutoSpells, mayhemAutoItems } = settings.get()
    if (mayhemAutoSpells && state.championId !== handled) {
      handled = state.championId
      autoApply(state.championId).catch((error) =>
        log(`Could not load the recommended summoner spells: ${error?.message ?? error}`),
      )
    }
    if (itemSets && mayhemAutoItems && state.championId !== handledItems) {
      handledItems = state.championId
      itemSets.importItemSet(state.championId).then((result) => {
        if (!result.ok) log(`Could not import the item set: ${result.error.message}`)
      })
    }
  }
  champSelect.onChange(maybeAuto)
  // Turning the setting on in the middle of a champion select applies to the current champion.
  settings.onChange(() => maybeAuto(champSelect.get()))

  return {
    /**
     * Set the player's summoner spells during an ARAM: Mayhem champion select.
     *
     * @param {unknown} spell1Id
     * @param {unknown} spell2Id
     * @returns {Promise<Result<{ changed: boolean }>>}
     */
    applySpells(spell1Id, spell2Id) {
      if (
        !Number.isInteger(spell1Id) ||
        !Number.isInteger(spell2Id) ||
        /** @type {number} */ (spell1Id) < 1 ||
        /** @type {number} */ (spell2Id) < 1 ||
        spell1Id === spell2Id
      ) {
        return Promise.resolve(fail('INVALID_INPUT', 'Invalid summoner spells.'))
      }
      return apply([/** @type {number} */ (spell1Id), /** @type {number} */ (spell2Id)])
    },
  }
}

/** @typedef {ReturnType<typeof createMayhemImportService>} MayhemImportService */
