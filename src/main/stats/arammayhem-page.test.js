import { describe, expect, it } from 'vitest'
import { parseAugmentTiers, parseChampionPage } from './arammayhem-page.js'

// A trimmed build page, with the markup the site uses (verified 2026-12-09, patch 26.23).
const row = (items, pick, win) =>
  `<div>${items.map((s) => `<a href="/items/${s}/" title="x"><img alt=""><span>x</span></a><span>›</span>`).join('')}</div>` +
  `<div><span>Pick Rate <span class="font-data">${pick}%</span></span><span>Win Rate <span class="font-data">${win}%</span></span></div>`
const PAGE = `
<h1>Morgana ARAM Mayhem Build</h1>
<dl><div><dt>Win Rate</dt><dd>53.89%</dd></div><div><dt>Tier</dt><dd><span>S+</span><span>#7</span></dd></div></dl>
<section><div>Best Augments for Morgana</div>
  <div><h3>Prismatic Augments</h3>
    <a href="/augments/infernal-conduit/"><div title="Infernal Conduit">Infernal Conduit</div>
      <span data-recommendation-rank="rarity">A+ · #11</span><span data-recommendation-rank="overall">Overall A+ · #28</span>
      <span>Appearance rate: <span>13.91%</span></span></a>
  </div>
  <div><h3>Gold Augments</h3>
    <a href="/augments/bees/"><span data-recommendation-rank="rarity">S · #2</span>
      <span>Appearance rate: <span>12.11%</span></span></a>
  </div>
</section>
<section><div>Augment Combos for Morgana</div>
  <article data-combo-ref="curated:morgana-infernal-conduit"><a><span>Infernal Conduit combo</span>
    <span data-slot="badge">A</span><span data-slot="badge">Strong</span></a>
    <p class="x">CC a group or drop W for rapid Infernal Conduit stacking.</p></article>
  <article data-combo-ref="user:123"><p>Not a curated one</p></article>
  <article data-combo-ref="curated:morgana-eureka"><a><span data-slot="badge">B+</span></a><p>Don&#39;t miss it.</p></article>
</section>
<section><div>Skill Priority</div>
  <div><span>Q&gt;E&gt;W</span><span>Pick Rate <span>34.83%</span></span><span>Win Rate <span>51.87%</span></span></div>
  <div><table></table><span>Pick Rate <span>12.25%</span></span><span>Win Rate <span>52.02%</span></span>
    <span class="sr-only">Skill Sequence: Q W E Q Q R Q E Q E R E E W W</span></div>
  <div><span>W&gt;Q&gt;E</span><span>Pick Rate <span>15.00%</span></span><span>Win Rate <span>52.69%</span></span></div>
</section>
<section><div>Starting Items</div>${row(['fated_ashes', 'tear_of_the_goddess'], '8.84', '54.13')}${row(['lost_chapter'], '32.14', '53.58')}</section>
<section><div>Boots</div>${row(['sorcerers_shoes'], '32.30', '51.87')}</section>
<section><div>Core Builds</div>${row(['blackfire_torch', 'liandrys_torment'], '23.58', '53.15')}</section>
<section><div>Other completed items</div>${row(['zhonyas_hourglass'], '30.95', '47.59')}</section>
`

describe('parseChampionPage', () => {
  const page = parseChampionPage(PAGE)

  it('reads the champion tier and the augments by rarity, without win rates', () => {
    expect(page.tier).toEqual({ label: 'S+', rank: 7 })
    expect(page.augments).toEqual([
      { slug: 'infernal-conduit', rarity: 'prismatic', tier: 'A+', rank: 11, pickRate: 0.1391 },
      { slug: 'bees', rarity: 'gold', tier: 'S', rank: 2, pickRate: 0.1211 },
    ])
  })

  it('reads the notes of the curated combos only', () => {
    expect(page.combos).toEqual([
      {
        slug: 'morgana-infernal-conduit',
        rating: 'A',
        note: 'CC a group or drop W for rapid Infernal Conduit stacking.',
      },
      { slug: 'morgana-eureka', rating: 'B+', note: "Don't miss it." },
    ])
  })

  it('reads the skill order and the items with their rates', () => {
    expect(page.skillPriorities.map((p) => p.order.join(''))).toEqual(['QEW', 'WQE'])
    expect(page.skillPriorities[0]).toMatchObject({ pickRate: 0.3483, winRate: 0.5187 })
    expect(page.skillOrders).toHaveLength(1)
    expect(page.skillOrders[0].order).toHaveLength(15)
    expect(page.starterItems).toEqual([
      { slugs: ['fated_ashes', 'tear_of_the_goddess'], pickRate: 0.0884, winRate: 0.5413 },
      { slugs: ['lost_chapter'], pickRate: 0.3214, winRate: 0.5358 },
    ])
    expect(page.coreItems[0].slugs).toEqual(['blackfire_torch', 'liandrys_torment'])
    expect(page.boots[0].slugs).toEqual(['sorcerers_shoes'])
    expect(page.lastItems[0].slugs).toEqual(['zhonyas_hourglass'])
  })

  it('refuses a page with no build data (the layout changed)', () => {
    expect(() => parseChampionPage('<html><h1>Not found</h1></html>')).toThrow()
  })
})

describe('parseAugmentTiers', () => {
  const row = (slug, tier) =>
    `<a href="/augments/${slug}/" class="augment-rank-row grid" data-rarity="gold"><img alt="x">` +
    `<div class="text-right font-data text-base font-semibold text-tier-s">${tier}</div>` +
    `<div class="hidden">59.90%</div></a>`

  it('reads the tier letter of each augment row by its page name', () => {
    const tiers = parseAugmentTiers(
      `<main>${row('jeweled-gauntlet', 'S')}${row('ocean-soul', 'A-')}${row('odd', '')}</main>`,
    )
    expect([...tiers]).toEqual([
      ['jeweled-gauntlet', 'S'],
      ['ocean-soul', 'A-'],
    ])
  })

  it('fails when the page has no tiers at all', () => {
    expect(() => parseAugmentTiers('<main>nothing</main>')).toThrow()
  })
})
