import { z } from 'zod'
import { StatsError } from './errors.js'

/**
 * Reads a champion's build page on arammayhem.com (`/build/<champion>/`). The page is the only
 * place the site shows a champion's build, its augment ranking and the notes on its combos; the
 * open dataset has none of it. It is read only when the player opens that champion, and anything
 * the page does not give is simply left out. Augment win rates are never read.
 * See docs/stats-sources.md.
 *
 * @typedef {import('./types.js').ArammayhemChampionPage} ArammayhemChampionPage
 */

const decode = (/** @type {string} */ text) =>
  text
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&')
/** The text inside some markup. @param {string} html */
const textOf = (html) =>
  decode(html.replace(/<[^>]*>/g, ''))
    .replace(/\s+/g, ' ')
    .trim()
/** "13.91" -> 0.1391 @param {string} percent */
const share = (percent) => Math.round(Number(percent) * 100) / 10_000

/**
 * The part of the page from a section's title to the end of its `<section>`.
 *
 * @param {string} html
 * @param {string} title
 */
function section(html, title) {
  const start = html.indexOf(`>${title}`)
  if (start < 0) return ''
  const end = html.indexOf('</section>', start)
  return html.slice(start, end < 0 ? undefined : end)
}

/** "A+ · #11" -> `{ label: 'A+', rank: 11 }` @param {string} text */
function tierOf(text) {
  const m = /^([A-Z][+-]?)\s*·\s*#(\d+)/.exec(text.trim())
  return m ? { label: m[1], rank: Number(m[2]) } : null
}

/**
 * Item rows: the items in order, then the pick and win rates (a row ends at its win rate).
 *
 * @param {string} html  A section.
 */
function itemRows(html) {
  const rows = []
  /** @type {string[]} */
  let slugs = []
  let pick = null
  const token =
    /href="\/items\/([A-Za-z0-9_'-]+)\/"|Pick Rate\s*(?:<[^>]*>\s*)*([\d.]+)%|Win Rate\s*(?:<[^>]*>\s*)*([\d.]+)%/g
  for (const m of html.matchAll(token)) {
    if (m[1]) slugs.push(m[1])
    else if (m[2]) pick = share(m[2])
    else if (m[3]) {
      if (slugs.length > 0 && pick !== null) {
        rows.push({ slugs, pickRate: pick, winRate: share(m[3]) })
      }
      slugs = []
      pick = null
    }
  }
  return rows
}

/** @param {string} html  The Skill Priority section. */
function skills(html) {
  /** @type {{ order: string[], pickRate: number, winRate: number }[]} */
  const priorities = []
  /** @type {{ order: string[], pickRate: number, winRate: number }[]} */
  const orders = []
  /** @type {{ order: string[], pick: number | null, win: number | null } | null} */
  let group = null
  /** @type {{ pick: number | null, win: number | null }} */
  let pending = { pick: null, win: null }
  const token =
    /([QWER])&gt;([QWER])&gt;([QWER])<\/span>|Skill Sequence:\s*([QWER ]+)|Pick Rate\s*(?:<[^>]*>\s*)*([\d.]+)%|Win Rate\s*(?:<[^>]*>\s*)*([\d.]+)%/g
  for (const m of html.matchAll(token)) {
    if (m[1]) {
      if (group && group.pick !== null && group.win !== null) {
        priorities.push({ order: group.order, pickRate: group.pick, winRate: group.win })
      }
      group = { order: [m[1], m[2], m[3]], pick: null, win: null }
      pending = { pick: null, win: null }
    } else if (m[4]) {
      const order = m[4].trim().split(/\s+/)
      if (order.length >= 15 && pending.pick !== null && pending.win !== null) {
        orders.push({ order: order.slice(0, 15), pickRate: pending.pick, winRate: pending.win })
      }
      pending = { pick: null, win: null }
    } else if (m[5] || m[6]) {
      const value = share(m[5] || m[6])
      const key = m[5] ? 'pick' : 'win'
      // The first pick and win after a heading are the group's; the rest belong to its paths.
      if (group && group[key] === null) group[key] = value
      else pending[key] = value
    }
  }
  if (group && group.pick !== null && group.win !== null) {
    priorities.push({ order: group.order, pickRate: group.pick, winRate: group.win })
  }
  return { priorities, orders }
}

/** @param {string} html */
function augments(html) {
  const out = []
  const part = section(html, 'Best Augments for')
  for (const group of part.split(/<h3[^>]*>/).slice(1)) {
    const rarity = /^(Prismatic|Gold|Silver) Augments/.exec(group)?.[1]?.toLowerCase()
    if (!rarity) continue
    for (const card of group.split('<a href="/augments/').slice(1)) {
      const slug = /^([a-z0-9-]+)\//.exec(card)?.[1]
      const tier = tierOf(
        textOf(/data-recommendation-rank="rarity"[^>]*>([^<]*)</.exec(card)?.[1] ?? ''),
      )
      const rate = /Appearance rate:\s*(?:<[^>]*>\s*)*([\d.]+)%/.exec(card)?.[1]
      if (slug && tier && rate) {
        out.push({ slug, rarity, tier: tier.label, rank: tier.rank, pickRate: share(rate) })
      }
    }
  }
  return out
}

/** @param {string} html */
function combos(html) {
  const out = []
  for (const chunk of html.split('<article').slice(1)) {
    const card = chunk.slice(0, chunk.indexOf('</article>') + 1 || undefined)
    const slug = /data-combo-ref="curated:([^"]+)"/.exec(card)?.[1]
    if (!slug) continue
    const badges = [...card.matchAll(/data-slot="badge"[^>]*>([^<]*)</g)].map((m) => textOf(m[1]))
    const note = /<p[^>]*>(.*?)<\/p>/s.exec(card)?.[1]
    out.push({
      slug,
      rating: badges.find((b) => /^[SABCD][+-]?$/.test(b)) ?? null,
      note: note ? textOf(note) || null : null,
    })
  }
  return out
}

const rate = z.number().min(0).max(1)
const itemRow = z.object({ slugs: z.array(z.string()).min(1), pickRate: rate, winRate: rate })
const skillRow = z.object({ order: z.array(z.string()).min(3), pickRate: rate, winRate: rate })
const pageSchema = z.object({
  tier: z.object({ label: z.string(), rank: z.number().int() }).nullable(),
  augments: z.array(
    z.object({
      slug: z.string(),
      rarity: z.enum(['prismatic', 'gold', 'silver']),
      tier: z.string(),
      rank: z.number().int(),
      pickRate: rate,
    }),
  ),
  combos: z.array(
    z.object({ slug: z.string(), rating: z.string().nullable(), note: z.string().nullable() }),
  ),
  skillPriorities: z.array(skillRow),
  skillOrders: z.array(skillRow),
  starterItems: z.array(itemRow),
  boots: z.array(itemRow),
  coreItems: z.array(itemRow),
  lastItems: z.array(itemRow),
})

/**
 * @param {string} html
 * @returns {ArammayhemChampionPage}
 */
export function parseChampionPage(html) {
  const tier = tierOf(
    textOf(/<dt[^>]*>Tier<\/dt>\s*<dd[^>]*>(.*?)<\/dd>/s.exec(html)?.[1] ?? '').replace(
      /^([A-Z][+-]?)\s*(#\d+)/,
      '$1 · $2',
    ),
  )
  const skill = skills(section(html, 'Skill Priority'))
  const page = pageSchema.parse({
    tier,
    augments: augments(html),
    combos: combos(section(html, 'Augment Combos for')),
    skillPriorities: skill.priorities,
    skillOrders: skill.orders,
    starterItems: itemRows(section(html, 'Starting Items')),
    boots: itemRows(section(html, 'Boots')),
    coreItems: itemRows(section(html, 'Core Builds')),
    lastItems: itemRows(section(html, 'Other completed items')),
  })
  const found =
    page.augments.length +
    page.skillOrders.length +
    page.coreItems.length +
    page.starterItems.length
  // A page that gave nothing at all is not a build page (or the layout changed).
  if (found === 0) {
    throw new StatsError('arammayhem.com build page has no build data', {
      code: 'INVALID_RESPONSE',
    })
  }
  return page
}

/**
 * The overall tier letter of every augment, from the site's augment list (`/augments/`): each row
 * is a link to the augment's page with its tier. Rows without a letter are left out.
 *
 * @param {string} html
 * @returns {Map<string, string>}  Page name (`jeweled-gauntlet`) -> tier (`S`, `A-` ...).
 */
export function parseAugmentTiers(html) {
  /** @type {Map<string, string>} */
  const tiers = new Map()
  const row = /<a href="\/augments\/([a-z0-9-]{1,80})\/" class="augment-rank-row[^>]*>(.*?)<\/a>/gs
  for (const m of html.matchAll(row)) {
    const letter = /class="[^"]*text-tier-[a-z-]*"[^>]*>\s*([A-Z][+-]?)\s*<\/div>/.exec(m[2])?.[1]
    if (letter) tiers.set(m[1], letter)
  }
  if (tiers.size === 0) {
    throw new StatsError('arammayhem.com augment list has no tiers', { code: 'INVALID_RESPONSE' })
  }
  return tiers
}
