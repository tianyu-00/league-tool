import { buildModeFor, opggPosition } from '@shared/modes.js'

/** @typedef {import('./champ-select-service.js').ChampSelectService} ChampSelectService */
/** @typedef {import('./champ-select-service.js').ChampSelectState} ChampSelectState */
/** @typedef {import('./game-data-service.js').GameDataService} GameDataService */
/** @typedef {import('./settings-service.js').SettingsService} SettingsService */
/** @typedef {import('../stats/index.js').StatsClient} StatsClient */
/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */
/** @typedef {import('./rune-service.js').RuneService} RuneService */
/** @typedef {import('@shared/modes.js').BuildMode} BuildMode */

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
 * What an import needs to know about the champion select: the mode (and so which data and which
 * spells), the player's role and their champion.
 *
 * @typedef {{ mode: BuildMode, position: string | null }} Target
 */

/**
 * Imports in a champion select of a mode with builds (Summoner's Rift, ARAM, URF, ARAM: Mayhem):
 * the player's summoner spells set to the most played pair, the champion's build as an item set
 * and its most played rune page. On request (a button) or, when the player turned a setting on, by
 * itself whenever their champion (or role) changes. Only the spells the client allows in the mode
 * are used (normal ARAM data can recommend Exhaust, which Mayhem does not have). It acts only
 * during the champion select, through the same client calls its own pickers use; nothing happens
 * in the game.
 *
 * @param {{
 *   lcu: Pick<LcuClient, 'get' | 'patch'>,
 *   champSelect: Pick<ChampSelectService, 'get' | 'onChange'>,
 *   gameData: Pick<GameDataService, 'spellsForMode'>,
 *   stats: Pick<StatsClient, 'opgg'>,
 *   settings: Pick<SettingsService, 'get' | 'onChange'>,
 *   itemSets?: Pick<import('./item-set-service.js').ItemSetService, 'importItemSet'>,
 *   runes?: Pick<RuneService, 'importRunes'>,
 *   log?: (message: string) => void,
 * }} deps
 */
export function createBuildImportService({
  lcu,
  champSelect,
  gameData,
  stats,
  settings,
  itemSets,
  runes,
  log = (message) => console.warn(message),
}) {
  const allowedSpells = async (/** @type {string} */ gameMode) =>
    new Set(await gameData.spellsForMode(gameMode))

  /**
   * The mode and role of the champion select. On Summoner's Rift without a role (a blind pick, a
   * custom game) the champion's most played role is used.
   *
   * @param {ChampSelectState} state
   * @param {number} championId
   * @returns {Promise<Target | null>}  Null outside a champion select of a mode with builds.
   */
  async function targetFor(state, championId) {
    const mode = buildModeFor(state.queueId)
    if (!state.active || !mode) return null
    if (!mode.positional) return { mode, position: null }
    const own = opggPosition(state.players.find((p) => p.isMe)?.position)
    if (own) return { mode, position: own }
    // Any role's data lists the roles the champion is played in.
    const any = await stats.opgg.getBuild(championId, { mode: mode.opgg, position: 'top' })
    return { mode, position: opggPosition(any.positions[0]?.position) ?? 'top' }
  }

  /**
   * @param {[number, number]} pair
   * @returns {Promise<Result<{ changed: boolean }>>}
   */
  async function apply(pair) {
    const state = champSelect.get()
    const mode = buildModeFor(state.queueId)
    if (!state.active || !mode) {
      return fail(
        'NOT_IN_CHAMP_SELECT',
        'Spells can only be set in a champion select (Summoner’s Rift, ARAM, URF or ARAM: Mayhem).',
      )
    }
    if (state.phase && CLOSED_PHASES.has(state.phase)) {
      return fail('TOO_LATE', 'The champion select is over.')
    }
    const allowed = await allowedSpells(mode.gameMode)
    if (allowed.size === 0)
      return fail('UNAVAILABLE', "The League client's spell list is not available.")
    if (!pair.every((id) => allowed.has(id))) {
      return fail('INVALID_INPUT', 'Those summoner spells cannot be used in this game mode.')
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

  // What was already handled in this champion select, by champion and role: each is done once, and
  // a swap to another champion (or role, or back) does it again.
  /** @type {string | null} */
  let handledSpells = null
  /** @type {string | null} */
  let handledItems = null
  /** @type {string | null} */
  let handledRunes = null

  /** @param {number} championId @param {Target} target */
  async function autoSpells(championId, { mode, position }) {
    const [build, allowed] = await Promise.all([
      stats.opgg.getBuild(championId, { mode: mode.opgg, position }),
      allowedSpells(mode.gameMode),
    ])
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
  async function maybeAuto(state) {
    const mode = buildModeFor(state.queueId)
    if (!state.active || !mode) {
      handledSpells = handledItems = handledRunes = null
      return
    }
    if (state.championId === null) return
    if (state.phase && CLOSED_PHASES.has(state.phase)) return
    const { mayhemAutoSpells, mayhemAutoItems, autoRunes } = settings.get()
    if (!mayhemAutoSpells && !mayhemAutoItems && !autoRunes) return
    const championId = state.championId
    let target
    try {
      target = await targetFor(state, championId)
    } catch (error) {
      log(`Could not tell the role: ${/** @type {Error} */ (error)?.message ?? error}`)
      return
    }
    // The champion select may have moved on while the role was looked up.
    if (!target || champSelect.get().championId !== championId) return
    const key = `${championId}|${target.position ?? ''}`
    if (mayhemAutoSpells && key !== handledSpells) {
      handledSpells = key
      autoSpells(championId, target).catch((error) =>
        log(`Could not load the recommended summoner spells: ${error?.message ?? error}`),
      )
    }
    if (itemSets && mayhemAutoItems && key !== handledItems) {
      handledItems = key
      itemSets
        .importItemSet(championId, {
          opgg: target.mode.opgg,
          position: target.position,
          mapId: target.mode.mapId,
        })
        .then((result) => {
          if (!result.ok) log(`Could not import the item set: ${result.error.message}`)
        })
    }
    // A mode without runes (ARAM: Mayhem) has none to set.
    if (runes && autoRunes && target.mode.runes && key !== handledRunes) {
      handledRunes = key
      runes
        .importRunes(championId, { opgg: target.mode.opgg, position: target.position })
        .then((result) => {
          if (!result.ok) log(`Could not set the runes: ${result.error.message}`)
        })
    }
  }
  champSelect.onChange((state) => void maybeAuto(state))
  // Turning a setting on in the middle of a champion select applies to the current champion.
  settings.onChange(() => void maybeAuto(champSelect.get()))

  return {
    /**
     * Set the player's summoner spells during a champion select.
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

/** @typedef {ReturnType<typeof createBuildImportService>} BuildImportService */
