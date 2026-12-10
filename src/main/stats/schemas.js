// zod schemas for the stats sites' responses and their normalisers. Parse at the boundary and
// return a normalised shape, so an upstream change breaks one file. Field names verified against
// the live sites, see docs/stats-sources.md.
import { z } from 'zod'

/** @typedef {import('./types.js').BuildOption} BuildOption */
/** @typedef {import('./types.js').ChampionBuild} ChampionBuild */
/** @typedef {import('./types.js').AugmentStat} AugmentStat */
/** @typedef {import('./types.js').ChampionTier} ChampionTier */
/** @typedef {import('./types.js').ArammayhemCombo} ArammayhemCombo */

// A number Riot or the site leaves out or changes becomes 0 instead of failing the whole response.
// Identifiers are required.
const num = z.number().catch(0)
const str = z.string().catch('')

/**
 * An array whose bad rows are skipped. It fails only when every row is bad, which means the
 * shape changed rather than one odd row.
 *
 * @template T
 * @param {z.ZodType<T>} schema
 */
const rows = (schema) =>
  z.array(z.unknown()).transform((items, ctx) => {
    const good = items.flatMap((item) => {
      const parsed = schema.safeParse(item)
      return parsed.success ? [parsed.data] : []
    })
    if (items.length > 0 && good.length === 0) {
      ctx.issues.push({ code: 'custom', message: 'no valid rows', input: items })
      return z.NEVER
    }
    return good
  })

const positiveInt = z.number().int().positive()

// ---------------------------------------------------------------------------------------------
// OP.GG: builds (normal ARAM data)

// Every option OP.GG lists (about 30 at most), bounded so an odd response cannot grow without limit.
const MAX_OPTIONS = 50
const ABILITY = z.enum(['Q', 'W', 'E', 'R'])

const optionRow = z.object({
  ids: z.array(positiveInt).min(1).max(6),
  play: num,
  win: num,
  pick_rate: num,
})
// A rune page: the keystone and three more runes of the main tree, two of the second tree, and the
// three stat shards; nine in all.
const runeRow = z.object({
  primary_page_id: positiveInt,
  primary_rune_ids: z.array(positiveInt).length(4),
  secondary_page_id: positiveInt,
  secondary_rune_ids: z.array(positiveInt).length(2),
  stat_mod_ids: z.array(positiveInt).length(3),
  play: num,
  win: num,
  pick_rate: num,
})
const positionRow = z.object({
  name: z.string(),
  stats: z.object({ role_rate: num }).catch({ role_rate: 0 }),
})
const skillRow = z.object({
  order: z.array(ABILITY).length(15),
  play: num,
  win: num,
  pick_rate: num,
})
const priorityRow = z.object({
  ids: z.array(ABILITY).min(1).max(4),
  play: num,
  win: num,
  pick_rate: num,
})

/** @param {{ play: number, win: number }} row */
const winRate = (row) => (row.play > 0 ? Math.min(1, Math.max(0, row.win / row.play)) : null)

/**
 * Every played option, the most played first, at most MAX_OPTIONS.
 *
 * @template {{ play: number, win: number, pick_rate: number }} R
 * @param {R[]} list
 */
const best = (list) =>
  list
    .filter((row) => row.play > 0)
    .sort((a, b) => b.play - a.play)
    .slice(0, MAX_OPTIONS)

/** @param {z.infer<typeof optionRow>[]} list @returns {BuildOption[]} */
const options = (list) =>
  best(list).map((row) => ({
    ids: row.ids,
    games: row.play,
    pickRate: row.pick_rate,
    winRate: winRate(row),
  }))

export const buildResponseSchema = z
  .object({
    data: z.object({
      summary: z.object({
        id: positiveInt,
        average_stats: z.object({ play: num }).catch({ play: 0 }),
        positions: rows(positionRow).catch([]),
      }),
      summoner_spells: rows(optionRow).catch([]),
      starter_items: rows(optionRow).catch([]),
      core_items: rows(optionRow).catch([]),
      boots: rows(optionRow).catch([]),
      last_items: rows(optionRow).catch([]),
      skills: rows(skillRow).catch([]),
      skill_masteries: rows(priorityRow).catch([]),
      runes: rows(runeRow).catch([]),
    }),
  })
  .transform(
    ({ data }) =>
      /** @type {ChampionBuild} */ ({
        championId: data.summary.id,
        games: data.summary.average_stats.play,
        summonerSpells: options(data.summoner_spells),
        starterItems: options(data.starter_items),
        coreItems: options(data.core_items),
        boots: options(data.boots),
        lastItems: options(data.last_items),
        runePages: best(data.runes).map((row) => ({
          primaryStyleId: row.primary_page_id,
          subStyleId: row.secondary_page_id,
          // main tree (4), second tree (2), shards (3): the order the client's page takes
          perkIds: [...row.primary_rune_ids, ...row.secondary_rune_ids, ...row.stat_mod_ids],
          games: row.play,
          pickRate: row.pick_rate,
          winRate: winRate(row),
        })),
        positions: data.summary.positions
          .map((row) => ({ position: row.name, roleRate: row.stats.role_rate }))
          .sort((a, b) => b.roleRate - a.roleRate),
        skillOrders: best(data.skills).map((row) => ({
          order: row.order,
          games: row.play,
          pickRate: row.pick_rate,
          winRate: winRate(row),
        })),
        skillPriorities: best(data.skill_masteries).map((row) => ({
          order: row.ids,
          games: row.play,
          pickRate: row.pick_rate,
          winRate: winRate(row),
        })),
      }),
  )

// ---------------------------------------------------------------------------------------------
// OP.GG: Mayhem augments per champion and Mayhem champion tiers

const augmentRow = z.object({ id: positiveInt, tier: z.number(), performance: num, popular: num })

/** Best first: lowest tier, then highest score. No win rates exist in this data or this shape. */
export const augmentsResponseSchema = z.object({ data: rows(augmentRow) }).transform(
  ({ data }) =>
    /** @type {AugmentStat[]} */ (
      data
        .map((row) => ({
          id: row.id,
          tier: row.tier,
          score: row.performance,
          // `popular` is a percentage.
          pickRate: Math.min(1, Math.max(0, row.popular / 100)),
        }))
        .sort((a, b) => a.tier - b.tier || b.score - a.score)
    ),
)

const tierRow = z.object({ champion_id: positiveInt, tier: z.number(), rank: num })

export const tiersResponseSchema = z
  .object({ data: rows(tierRow) })
  .transform(
    ({ data }) =>
      /** @type {ChampionTier[]} */ (
        data
          .map((row) => ({ championId: row.champion_id, tier: row.tier, rank: row.rank }))
          .sort((a, b) => a.rank - b.rank)
      ),
  )

// ---------------------------------------------------------------------------------------------
// arammayhem.com: curated combos (open dataset, CC BY 4.0)

const comboRow = z.object({
  comboId: z.number().int(),
  slug: z.string().min(1).max(120),
  championId: z.string().min(1).max(40),
  augmentIds: z.array(z.string().min(1).max(80)).min(1).max(30),
  augmentNames: z.array(z.record(z.string(), z.string()).catch({})).catch([]),
  types: z.array(z.string().max(30)).max(10).catch([]),
  url: str,
})

// Links shown to the player must lead to the site that credits the data.
const SITE = 'https://arammayhem.com/'

const names = z.record(z.string(), z.string()).catch({})

/** The dataset's champion list: Riot key and the page name (`/build/<slug>/`). */
export const championIndexSchema = z
  .object({
    rows: rows(
      z.object({ championId: z.string().min(1).max(40), slug: z.string().min(1).max(60) }),
    ),
  })
  .transform(({ rows: list }) => new Map(list.map((r) => [r.championId, r.slug])))

/** The dataset's augment list: page name and the name in every language of the site. */
export const augmentIndexSchema = z
  .object({
    rows: rows(
      z.object({ slug: z.string().min(1).max(80), name: names, pickRate: z.number().catch(0) }),
    ),
  })
  // `pickRate` is the augment's overall pick rate, in percent in the file; here 0-1.
  .transform(({ rows: list }) =>
    list.map((r) => ({
      slug: r.slug,
      names: r.name,
      pickRate: Math.min(1, Math.max(0, r.pickRate / 100)),
    })),
  )

/** The dataset's item list: page name (`fated_ashes`) -> the game's item id. */
export const itemIndexSchema = z
  .object({
    rows: rows(
      z.object({
        itemId: z.string().min(1).max(80),
        gameItemId: z.union([z.string(), z.number()]).catch(''),
      }),
    ),
  })
  .transform(
    ({ rows: list }) =>
      new Map(
        list.flatMap((r) => {
          const id = Number(r.gameItemId)
          return Number.isInteger(id) && id > 0 ? [[r.itemId, id]] : []
        }),
      ),
  )

export const combosResponseSchema = z.object({ rows: rows(comboRow) }).transform(
  ({ rows: list }) =>
    /** @type {ArammayhemCombo[]} */ (
      list.map((row) => ({
        id: row.comboId,
        slug: row.slug,
        championKey: row.championId,
        augments: row.augmentIds.map((slug, i) => ({ slug, names: row.augmentNames[i] ?? {} })),
        tags: row.types,
        url: row.url.startsWith(SITE) ? row.url : null,
      }))
    ),
)

/**
 * arammayhem.com's combo index (the page's own list of every combo): only the combos players
 * submitted are read, one bad card skipped. Augments come with the names to match them by.
 */
const communityCard = z.object({
  source: z.literal('community'),
  id: z.string().min(1).max(80),
  championId: z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,39}$/),
  augmentId: z.string().min(1).max(80),
  extraAugmentIds: z.array(z.string().min(1).max(80)).max(30).catch([]),
  comboName: z.string().max(200).nullable().catch(null),
  description: z.string().max(4000).nullable().catch(null),
  englishDescription: z.string().max(4000).nullable().catch(null),
  upvoteCount: num,
})

export const communityCombosSchema = z
  .object({
    augments: z
      .array(
        z.object({
          id: z.string().min(1).max(80),
          name: str,
          englishName: str,
        }),
      )
      .catch([]),
    cards: z.array(z.unknown()),
  })
  .transform(({ augments, cards }) => {
    const known = new Map(augments.map((a) => [a.id, { en: a.englishName, local: a.name }]))
    return /** @type {import('./types.js').ArammayhemCommunityCombo[]} */ (
      cards.flatMap((raw) => {
        const parsed = communityCard.safeParse(raw)
        if (!parsed.success) return []
        const card = parsed.data
        return [
          {
            id: card.id,
            championKey: card.championId,
            augments: [card.augmentId, ...card.extraAugmentIds].map((slug) => ({
              slug,
              names: known.get(slug) ?? {},
            })),
            name: card.comboName?.trim() || null,
            description: (card.description ?? card.englishDescription)?.trim() || null,
            upvotes: Math.max(0, Math.round(card.upvoteCount)),
            url: `${SITE}build/${card.championId.toLowerCase()}/`,
          },
        ]
      })
    )
  })
