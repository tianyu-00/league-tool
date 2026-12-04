import { opggPosition, parseBuildRequest } from '@shared/modes.js'
import { StatsError, mapCombos } from '../stats/index.js'

/** @typedef {import('../stats/index.js').StatsClient} StatsClient */
/** @typedef {import('./game-data-service.js').GameDataService} GameDataService */
/** @typedef {import('../stats/types.js').ChampionBuild} ChampionBuild */
/** @typedef {import('../stats/types.js').MayhemCombo} MayhemCombo */
/** @typedef {import('../stats/types.js').ChampionTier} ChampionTier */

/**
 * An augment's stats for one champion, with the rarity from the client's own list (null for
 * augments without one, such as event augments). Names and icons come from the game-data lists
 * the renderer already has, by id.
 *
 * @typedef {import('../stats/types.js').AugmentStat & {
 *   rarity: 'silver' | 'gold' | 'prismatic' | null,
 * }} MayhemAugment
 *
 * Which part of a champion's data could not be loaded.
 * @typedef {'build' | 'augments' | 'combos' | 'tier'} MayhemPart
 *
 * @typedef {Object} MayhemChampion
 * @property {number} championId
 * @property {{ tier: number, rank: number } | null} tier  Place in the Mayhem tier list; null when
 *   the champion is not listed or `unavailable` has `tier`.
 * @property {ChampionBuild | null} build  Normal ARAM build (Mayhem has none); null if unavailable.
 * @property {MayhemAugment[] | null} augments  Best first; null if unavailable.
 * @property {MayhemCombo[] | null} combos  Curated combos for the champion; null if unavailable.
 * @property {MayhemPart[]} unavailable
 *
 * Every operation resolves to data the renderer can show; it never throws across IPC.
 * @template T
 * @typedef {({ ok: true } & T) | { ok: false, error: { code: string, message: string } }} Result
 */

// The client's Mayhem augments have ids from 1000; the lower ids are Arena's.
const MAYHEM_AUGMENT_MIN_ID = 1000
/** The client's game mode for ARAM: Mayhem (the modes each summoner spell allows). */
export const MAYHEM_GAME_MODE = 'KIWI'

/** @param {unknown} championId */
const isChampionId = (championId) =>
  Number.isInteger(championId) &&
  /** @type {number} */ (championId) > 0 &&
  /** @type {number} */ (championId) <= 100_000

/**
 * A message for the player; the cause stays in the main process.
 *
 * @param {unknown} error
 * @returns {{ ok: false, error: { code: string, message: string } }}
 */
function toErrorResult(error) {
  if (error instanceof StatsError) {
    const message =
      error.code === 'RATE_LIMITED'
        ? 'The stats site is busy right now. Try again in a moment.'
        : error.code === 'TIMEOUT' || error.code === 'NETWORK'
          ? 'Could not reach the stats site.'
          : error.code === 'INVALID_INPUT'
            ? 'Invalid request.'
            : 'The stats site returned something unexpected.'
    return { ok: false, error: { code: error.code, message } }
  }
  return { ok: false, error: { code: 'FAILED', message: 'Stats are not available right now.' } }
}

/**
 * ARAM: Mayhem data for the UI: a champion's augments, build and curated combos, and the Mayhem
 * tier list, combined from the stats sites and the client's game data. A part that cannot be
 * loaded is reported in `unavailable` and does not hide the others.
 *
 * @param {{
 *   stats: Pick<StatsClient, 'opgg' | 'arammayhem'>,
 *   gameData: Pick<GameDataService, 'augments' | 'champions' | 'augmentRarities' | 'spellsForMode'>,
 * }} deps
 */
export function createMayhemService({ stats, gameData }) {
  /**
   * The champion's combos, with their augments matched to the client's ids.
   *
   * @param {number} championId
   * @returns {Promise<MayhemCombo[]>}
   */
  async function combosFor(championId) {
    const [combos, augments, champions] = await Promise.all([
      stats.arammayhem.getCombos(),
      gameData.augments(),
      gameData.champions(),
    ])
    const mayhemAugments = augments.filter((a) => a.id >= MAYHEM_AUGMENT_MIN_ID)
    // Without the client's lists every combo would look unmatched; say "unavailable" instead.
    if (mayhemAugments.length === 0 || champions.length === 0) {
      throw new Error("The client's game data is not available")
    }
    const mapped = mapCombos(combos, { augments: mayhemAugments, champions })
    return mapped.combos.filter((c) => c.championId === championId)
  }

  /** Turns a synchronous throw (bad input) into a rejection, so allSettled sees it. */
  const attempt = (/** @type {() => Promise<any>} */ run) => Promise.resolve().then(run)

  return {
    /**
     * @param {unknown} championId
     * @returns {Promise<Result<MayhemChampion>>}
     */
    async getMayhemChampion(championId) {
      if (!isChampionId(championId)) {
        return { ok: false, error: { code: 'INVALID_INPUT', message: 'Invalid champion.' } }
      }
      const id = /** @type {number} */ (championId)
      const [build, augments, tiers, combos, rarities, spellIds] = await Promise.allSettled([
        attempt(() => stats.opgg.getBuild(id)),
        attempt(() => stats.opgg.getAugments(id)),
        attempt(() => stats.opgg.getChampionTiers()),
        attempt(() => combosFor(id)),
        gameData.augmentRarities(),
        gameData.spellsForMode(MAYHEM_GAME_MODE),
      ])

      /** @type {MayhemPart[]} */
      const unavailable = []
      const parts = /** @type {const} */ ([
        ['build', build],
        ['augments', augments],
        ['tier', tiers],
        ['combos', combos],
      ])
      for (const [part, result] of parts) if (result.status === 'rejected') unavailable.push(part)
      if (unavailable.length === parts.length) {
        // Nothing loaded: report why instead of an empty page.
        return toErrorResult(/** @type {PromiseRejectedResult} */ (build).reason)
      }

      const rarityOf = rarities.status === 'fulfilled' ? rarities.value : {}
      // The build is normal ARAM data, which can recommend a spell Mayhem does not have (Exhaust):
      // leave those out. If the client's spell list is unavailable, keep everything.
      const playable = new Set(spellIds.status === 'fulfilled' ? spellIds.value : [])
      const mayhemBuild =
        build.status !== 'fulfilled'
          ? null
          : playable.size === 0
            ? build.value
            : {
                ...build.value,
                summonerSpells: build.value.summonerSpells.filter((option) =>
                  option.ids.every((id) => playable.has(id)),
                ),
              }
      const listed =
        tiers.status === 'fulfilled' ? tiers.value.find((t) => t.championId === id) : undefined
      return {
        ok: true,
        championId: id,
        tier: listed ? { tier: listed.tier, rank: listed.rank } : null,
        build: mayhemBuild,
        augments:
          augments.status === 'fulfilled'
            ? augments.value.map((a) => ({ ...a, rarity: rarityOf[a.id] ?? null }))
            : null,
        combos: combos.status === 'fulfilled' ? combos.value : null,
        unavailable,
      }
    },

    /**
     * A champion's build in a mode that has its own data: normal ARAM, Summoner's Rift (for a
     * role: the champion's most played one when none is given) or URF. Items, summoner spells
     * the mode allows, skill order and runes.
     *
     * @param {unknown} request  `{ championId, mode: 'aram' | 'rift' | 'urf', position? }`
     * @returns {Promise<Result<{ championId: number, mode: string, position: string | null, positions: ChampionBuild['positions'], build: ChampionBuild }>>}
     */
    async getChampionBuild(request) {
      const { championId, mode, position } = /** @type {any} */ (request ?? {})
      const asked = parseBuildRequest(mode, position)
      if (!isChampionId(championId) || !asked) {
        return { ok: false, error: { code: 'INVALID_INPUT', message: 'Invalid request.' } }
      }
      try {
        let role = asked.position
        if (asked.mode.positional && !role) {
          // Any role's data lists the roles the champion is played in.
          const any = await stats.opgg.getBuild(championId, {
            mode: asked.mode.opgg,
            position: 'top',
          })
          role = opggPosition(any.positions[0]?.position) ?? 'top'
        }
        const [build, spellIds] = await Promise.all([
          stats.opgg.getBuild(championId, { mode: asked.mode.opgg, position: role }),
          gameData.spellsForMode(asked.mode.gameMode).catch(() => []),
        ])
        // Only the spells the mode has; with the client's list unavailable, everything stays.
        const playable = new Set(spellIds)
        return {
          ok: true,
          championId,
          mode: asked.mode.key,
          position: role,
          positions: build.positions,
          build:
            playable.size === 0
              ? build
              : {
                  ...build,
                  summonerSpells: build.summonerSpells.filter((o) =>
                    o.ids.every((id) => playable.has(id)),
                  ),
                },
        }
      } catch (error) {
        return toErrorResult(error)
      }
    },

    /**
     * The Mayhem champion tier list, best first.
     *
     * @returns {Promise<Result<{ tiers: ChampionTier[] }>>}
     */
    async getMayhemTiers() {
      try {
        return { ok: true, tiers: await stats.opgg.getChampionTiers() }
      } catch (error) {
        return toErrorResult(error)
      }
    },
  }
}

/** @typedef {ReturnType<typeof createMayhemService>} MayhemService */
