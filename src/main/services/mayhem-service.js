import { opggPosition, parseBuildRequest } from '@shared/modes.js'
import { StatsError, createAugmentMatcher, mapCombos, mapCommunityCombos } from '../stats/index.js'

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
 * @property {{ tier: number, rank: number, label?: string } | null} tier  Place in the Mayhem tier
 *   list; null when the champion is not listed or `unavailable` has `tier`. `label`: the source's
 *   own letter (arammayhem.com's `S+`), else the number is the label.
 * @property {'opgg' | 'arammayhem'} source  Which site the augments, tier and combos are from (the
 *   player's choice).
 * @property {'opgg' | 'arammayhem'} buildSource  Which site the build is from (the player's own
 *   choice; OP.GG's is normal ARAM's, as Mayhem has none). Its summoner spells are always OP.GG's.
 * @property {ChampionBuild | null} build  The build; null if unavailable.
 * @property {MayhemAugment[] | null} augments  Best first; null if unavailable.
 * @property {{ id: number, pickRate: number, tier?: number, label?: string }[] | null} [overall]
 *   arammayhem.com only: every augment's pick rate (and overall tier, when the site's list could be
 *   read) over all champions, for the ones its champion page does not rank.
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
      error.code === 'HTTP' && error.status === 404
        ? 'The stats site has nothing for this champion.'
        : error.code === 'RATE_LIMITED'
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
 *   settings?: {
 *     get: () => {
 *       championInfoSource?: 'opgg' | 'arammayhem',
 *       buildSource?: 'opgg' | 'arammayhem',
 *       opggCombos?: boolean,
 *     },
 *   },
 * }} deps
 */
export function createMayhemService({ stats, gameData, settings }) {
  /** Which site the champion data comes from now: the player's choice (OP.GG by default). */
  const sourceNow = (/** @type {unknown} */ asked) => {
    const source =
      asked === 'opgg' || asked === 'arammayhem' ? asked : settings?.get().championInfoSource
    return source === 'arammayhem' ? 'arammayhem' : 'opgg'
  }

  /** Which site the build comes from now: the player's choice (OP.GG by default). */
  const buildSourceNow = () =>
    settings?.get().buildSource === 'arammayhem' ? 'arammayhem' : 'opgg'

  /**
   * @param {ChampionBuild} build
   * @param {number[]} spellIds
   * @returns {ChampionBuild}
   */
  function withMayhemSpells(build, spellIds) {
    // The build is normal ARAM data, which can recommend a spell Mayhem does not have (Exhaust):
    // leave those out. If the client's spell list is unavailable, keep everything.
    const playable = new Set(spellIds)
    return playable.size === 0
      ? build
      : {
          ...build,
          summonerSpells: build.summonerSpells.filter((o) => o.ids.every((id) => playable.has(id))),
        }
  }

  /**
   * OP.GG's build for ARAM (Mayhem has none of its own).
   *
   * @param {number} id
   * @returns {Promise<ChampionBuild>}
   */
  async function opggBuild(id) {
    const [build, spellIds] = await Promise.allSettled([
      attempt(() => stats.opgg.getBuild(id)),
      gameData.spellsForMode(MAYHEM_GAME_MODE),
    ])
    if (build.status === 'rejected') throw build.reason
    return withMayhemSpells(build.value, spellIds.status === 'fulfilled' ? spellIds.value : [])
  }

  /**
   * The build from the chosen site. arammayhem.com has no summoner spells, so those come from
   * OP.GG whenever they can be loaded.
   *
   * @param {number} id
   * @param {'opgg' | 'arammayhem'} from
   * @returns {Promise<ChampionBuild>}
   */
  async function buildFrom(id, from) {
    if (from === 'opgg') return opggBuild(id)
    const [site, spells] = await Promise.allSettled([fromArammayhem(id), opggBuild(id)])
    const build = site.status === 'fulfilled' && site.value.ok ? site.value.build : null
    if (!build) throw site.status === 'rejected' ? site.reason : new Error('No build')
    return {
      ...build,
      summonerSpells: spells.status === 'fulfilled' ? spells.value.summonerSpells : [],
    }
  }

  /**
   * The champion's combos, with their augments matched to the client's ids.
   *
   * @param {number} championId
   * @returns {Promise<MayhemCombo[]>}
   */
  async function combosFor(championId) {
    const [combos, augments, champions, community] = await Promise.all([
      stats.arammayhem.getCombos(),
      gameData.augments(),
      gameData.champions(),
      // The players' combos are extra: the curated ones still show when this fails.
      stats.arammayhem.getCommunityCombos().catch(() => []),
    ])
    const mayhemAugments = augments.filter((a) => a.id >= MAYHEM_AUGMENT_MIN_ID)
    // Without the client's lists every combo would look unmatched; say "unavailable" instead.
    if (mayhemAugments.length === 0 || champions.length === 0) {
      throw new Error("The client's game data is not available")
    }
    const catalogue = { augments: mayhemAugments, champions }
    const mapped = mapCombos(combos, catalogue)
    const players = mapCommunityCombos(
      community.filter((c) => c.championKey === champions.find((x) => x.id === championId)?.alias),
      catalogue,
    )
    return [...mapped.combos.filter((c) => c.championId === championId), ...players]
  }

  /** The augment letter tiers of arammayhem.com on OP.GG's 0 (best) to 5 scale, for colours. */
  const tierNumber = (/** @type {string} */ label) => {
    const letter = label[0]
    const plus = label.endsWith('+')
    const minus = label.endsWith('-')
    if (letter === 'S') return plus ? 0 : 1
    if (letter === 'A') return minus ? 3 : 2
    if (letter === 'B') return plus ? 3 : 4
    return 5
  }

  /**
   * A champion's data from arammayhem.com only: its build page (augment ranking, combo notes,
   * skill order and items) with the open dataset's lists to match the site's names to the
   * client's ids. No summoner spells or runes: the site has none.
   *
   * @param {number} id
   * @returns {Promise<Result<MayhemChampion>>}
   */
  async function fromArammayhem(id) {
    const champions = await gameData.champions()
    const alias = champions.find((c) => c.id === id)?.alias
    const slug = alias ? (await stats.arammayhem.getChampionIndex()).get(alias) : undefined
    if (!slug) {
      throw new StatsError('The champion has no page on arammayhem.com', {
        code: 'HTTP',
        status: 404,
      })
    }
    const [page, augmentIndex, itemIndex, combos, catalogue, rarities, augmentTiers] =
      await Promise.allSettled([
        attempt(() => stats.arammayhem.getChampionPage(slug)),
        attempt(() => stats.arammayhem.getAugmentIndex()),
        attempt(() => stats.arammayhem.getItemIndex()),
        attempt(() => combosFor(id)),
        gameData.augments(),
        gameData.augmentRarities(),
        attempt(() => stats.arammayhem.getAugmentTiers()),
      ])
    if (page.status === 'rejected' && combos.status === 'rejected') {
      throw page.reason
    }
    /** @type {MayhemPart[]} */
    const unavailable = []
    const rarityOf = rarities.status === 'fulfilled' ? rarities.value : {}

    /** @type {MayhemAugment[] | null} */
    let augments = null
    // Without the client's lists every augment would look unmatched: unavailable, not empty.
    const clientAugments =
      catalogue.status === 'fulfilled'
        ? catalogue.value.filter((a) => a.id >= MAYHEM_AUGMENT_MIN_ID)
        : []
    if (
      page.status === 'fulfilled' &&
      augmentIndex.status === 'fulfilled' &&
      clientAugments.length > 0
    ) {
      const match = createAugmentMatcher(clientAugments)
      const bySlug = new Map(augmentIndex.value.map((a) => [a.slug, a]))
      augments = page.value.augments.flatMap((a) => {
        const known = bySlug.get(a.slug)
        const augmentId = known ? match(known) : null
        return augmentId === null
          ? []
          : [
              {
                id: augmentId,
                tier: tierNumber(a.tier),
                label: a.tier,
                score: 0,
                pickRate: a.pickRate,
                rarity: rarityOf[augmentId] ?? a.rarity,
              },
            ]
      })
    } else unavailable.push('augments')

    /** @type {{ id: number, pickRate: number, tier?: number, label?: string }[] | null} */
    let overall = null
    if (augmentIndex.status === 'fulfilled' && clientAugments.length > 0) {
      const match = createAugmentMatcher(clientAugments)
      overall = augmentIndex.value.flatMap((a) => {
        const augmentId = a.pickRate > 0 ? match(a) : null
        if (augmentId === null) return []
        const label =
          augmentTiers.status === 'fulfilled' ? augmentTiers.value.get(a.slug) : undefined
        return [
          {
            id: augmentId,
            pickRate: a.pickRate,
            ...(label ? { tier: tierNumber(label), label } : {}),
          },
        ]
      })
    }

    /** @type {ChampionBuild | null} */
    let build = null
    if (page.status === 'fulfilled' && itemIndex.status === 'fulfilled') {
      const items = itemIndex.value
      /** @param {{ slugs: string[], pickRate: number, winRate: number }[]} rows */
      const options = (rows) =>
        rows.flatMap((row) => {
          const ids = row.slugs.map((s) => items.get(s))
          return ids.every((x) => x !== undefined)
            ? [
                {
                  ids: /** @type {number[]} */ (ids),
                  games: 0,
                  pickRate: row.pickRate,
                  winRate: row.winRate,
                },
              ]
            : []
        })
      const skills = (
        /** @type {{ order: string[], pickRate: number, winRate: number }[]} */ rows,
      ) => rows.map((r) => ({ ...r, games: 0 }))
      build = {
        championId: id,
        games: 0,
        summonerSpells: [],
        starterItems: options(page.value.starterItems),
        coreItems: options(page.value.coreItems),
        boots: options(page.value.boots),
        lastItems: options(page.value.lastItems),
        runePages: [],
        positions: [],
        skillOrders: skills(page.value.skillOrders),
        skillPriorities: skills(page.value.skillPriorities),
      }
    } else unavailable.push('build')

    if (page.status === 'rejected') unavailable.push('tier')
    const notes = new Map(
      page.status === 'fulfilled' ? page.value.combos.map((c) => [c.slug, c]) : [],
    )
    if (combos.status === 'rejected') unavailable.push('combos')
    const tier = page.status === 'fulfilled' ? page.value.tier : null
    return {
      ok: true,
      championId: id,
      source: 'arammayhem',
      tier: tier ? { tier: tierNumber(tier.label), rank: tier.rank, label: tier.label } : null,
      build,
      augments,
      overall,
      combos:
        combos.status === 'fulfilled'
          ? combos.value.map((c) =>
              c.source === 'community'
                ? c
                : {
                    ...c,
                    note: notes.get(c.slug)?.note ?? null,
                    rating: notes.get(c.slug)?.rating ?? null,
                  },
            )
          : null,
      unavailable,
    }
  }

  /**
   * arammayhem.com's combos for a champion with the site's comments, for the player who turned on
   * "combos with OP.GG". The comments are extra: the combos show without them when the champion's
   * page cannot be read.
   *
   * @param {number} id
   * @returns {Promise<MayhemCombo[]>}
   */
  async function combosWithNotes(id) {
    const [combos, notes] = await Promise.all([
      combosFor(id),
      (async () => {
        const champions = await gameData.champions()
        const alias = champions.find((c) => c.id === id)?.alias
        const slug = alias ? (await stats.arammayhem.getChampionIndex()).get(alias) : undefined
        if (!slug) return new Map()
        const page = await stats.arammayhem.getChampionPage(slug)
        return new Map(page.combos.map((c) => [c.slug, c]))
      })().catch(() => new Map()),
    ])
    return combos.map((c) =>
      c.source === 'community'
        ? c
        : {
            ...c,
            note: notes.get(c.slug)?.note ?? null,
            rating: notes.get(c.slug)?.rating ?? null,
          },
    )
  }

  /** Turns a synchronous throw (bad input) into a rejection, so allSettled sees it. */
  const attempt = (/** @type {() => Promise<any>} */ run) => Promise.resolve().then(run)

  /**
   * A champion with the augments, tier and combos from `source` and the build of the same site.
   *
   * @param {number} id
   * @param {unknown} source
   * @returns {Promise<Result<MayhemChampion>>}
   */
  async function championFrom(id, source) {
    if (sourceNow(source) === 'arammayhem') {
      try {
        const own = await fromArammayhem(id)
        return own.ok ? { ...own, buildSource: 'arammayhem' } : own
      } catch (error) {
        return toErrorResult(error)
      }
    }
    const withCombos = settings?.get().opggCombos === true
    const [build, augments, tiers, rarities, spellIds, combos] = await Promise.allSettled([
      attempt(() => stats.opgg.getBuild(id)),
      attempt(() => stats.opgg.getAugments(id)),
      attempt(() => stats.opgg.getChampionTiers()),
      gameData.augmentRarities(),
      gameData.spellsForMode(MAYHEM_GAME_MODE),
      // Only when the player asked for arammayhem.com's combos next to OP.GG's data.
      withCombos ? attempt(() => combosWithNotes(id)) : Promise.resolve(null),
    ])

    /** @type {MayhemPart[]} */
    const unavailable = []
    const parts = /** @type {const} */ ([
      ['build', build],
      ['augments', augments],
      ['tier', tiers],
    ])
    for (const [part, result] of parts) if (result.status === 'rejected') unavailable.push(part)
    if (unavailable.length === parts.length) {
      // Nothing loaded: report why instead of an empty page.
      return toErrorResult(/** @type {PromiseRejectedResult} */ (build).reason)
    }

    const rarityOf = rarities.status === 'fulfilled' ? rarities.value : {}
    const mayhemBuild =
      build.status !== 'fulfilled'
        ? null
        : withMayhemSpells(build.value, spellIds.status === 'fulfilled' ? spellIds.value : [])
    const listed =
      tiers.status === 'fulfilled' ? tiers.value.find((t) => t.championId === id) : undefined
    return {
      ok: true,
      championId: id,
      source: 'opgg',
      buildSource: 'opgg',
      tier: listed ? { tier: listed.tier, rank: listed.rank } : null,
      build: mayhemBuild,
      augments:
        augments.status === 'fulfilled'
          ? augments.value.map((a) => ({ ...a, rarity: rarityOf[a.id] ?? null }))
          : null,
      // The combos are extra: OP.GG's own data still shows when they cannot be loaded.
      combos: combos.status === 'fulfilled' ? combos.value : null,
      unavailable:
        withCombos && combos.status === 'rejected' ? [...unavailable, 'combos'] : unavailable,
    }
  }

  return {
    /**
     * @param {unknown} championId
     * @param {unknown} [source]  `opgg` or `arammayhem`; the player's setting when not given. It
     *   is the source of the augments, tier and combos; the build has a choice of its own.
     * @returns {Promise<Result<MayhemChampion>>}
     */
    async getMayhemChampion(championId, source) {
      if (!isChampionId(championId)) {
        return { ok: false, error: { code: 'INVALID_INPUT', message: 'Invalid champion.' } }
      }
      const id = /** @type {number} */ (championId)
      const result = await championFrom(id, source)
      if (!result.ok) return result
      const wanted = buildSourceNow()
      if (wanted === 'opgg' && result.buildSource === 'opgg') return result
      // The build has a source of its own: swap it in when it is not the one the page came with.
      try {
        return { ...result, buildSource: wanted, build: await buildFrom(id, wanted) }
      } catch {
        const unavailable = result.unavailable.includes('build')
          ? result.unavailable
          : [...result.unavailable, 'build']
        return { ...result, buildSource: wanted, build: null, unavailable }
      }
    },

    /**
     * Only the build, from a chosen site (the item set import and the item advice ask for their
     * own). The summoner spells are OP.GG's either way.
     *
     * @param {unknown} championId
     * @param {unknown} [source]  `opgg` or `arammayhem`; the player's choice when not given.
     * @returns {Promise<Result<{ build: ChampionBuild, source: 'opgg' | 'arammayhem' }>>}
     */
    async getMayhemBuild(championId, source) {
      if (!isChampionId(championId)) {
        return { ok: false, error: { code: 'INVALID_INPUT', message: 'Invalid champion.' } }
      }
      const from = source === 'opgg' || source === 'arammayhem' ? source : buildSourceNow()
      try {
        const build = await buildFrom(/** @type {number} */ (championId), from)
        return { ok: true, build, source: from }
      } catch (error) {
        return toErrorResult(error)
      }
    },

    /**
     * A champion in Arena from OP.GG: placements, build, augments (pick rates only) and the
     * teammates that fit.
     *
     * @param {unknown} championId
     * @returns {Promise<Result<import('../stats/types.js').ArenaChampion>>}
     */
    async getArenaChampion(championId) {
      if (!isChampionId(championId)) {
        return { ok: false, error: { code: 'INVALID_INPUT', message: 'Invalid champion.' } }
      }
      try {
        return {
          ok: true,
          ...(await stats.opgg.getArenaChampion(/** @type {number} */ (championId))),
        }
      } catch (error) {
        return toErrorResult(error)
      }
    },

    /**
     * The Arena champion tier list, best first.
     *
     * @returns {Promise<Result<{ tiers: ChampionTier[] }>>}
     */
    async getArenaTiers() {
      try {
        return { ok: true, tiers: await stats.opgg.getArenaTiers() }
      } catch (error) {
        return toErrorResult(error)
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
     * @param {unknown} [source]  `opgg` or `arammayhem`; the player's setting when not given.
     * @returns {Promise<Result<{ tiers: ChampionTier[] }>>}
     */
    async getMayhemTiers(source) {
      try {
        if (sourceNow(source) === 'arammayhem') {
          // Only the champions the site has a page for (no tier list in its open data).
          const [index, champions] = await Promise.all([
            stats.arammayhem.getChampionIndex(),
            gameData.champions(),
          ])
          const listed = champions.filter((c) => index.has(c.alias))
          return {
            ok: true,
            tiers: listed.map((c, i) => ({ championId: c.id, tier: 0, rank: i + 1 })),
          }
        }
        return { ok: true, tiers: await stats.opgg.getChampionTiers() }
      } catch (error) {
        return toErrorResult(error)
      }
    },
  }
}

/** @typedef {ReturnType<typeof createMayhemService>} MayhemService */
