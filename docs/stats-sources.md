# Third-party stats sources

What the ARAM: Mayhem features read from outside Riot, as checked on 2026-12-03 (patch 26.23).
Neither source is an official API; both can change without notice. Code will live in
`src/main/stats/`: zod at the boundary, normalised shapes, cache and rate limiter, graceful
failure. Credit the source wherever its data is shown.

No augment win rates are shown anywhere (arammayhem.com reports that Riot asks developers not to
publish Mayhem augment win rates). Tiers, scores and pick rates only.

## OP.GG

Host `https://lol-api-champion.op.gg`. JSON, no key, no cookies, no published terms or rate
limits. Responses are wrapped in `{ data: … }`. Unknown modes answer
`422 {"message":"Mode was invalid"}`, unknown tiers `422 {"message":"The selected tier is invalid."}`,
unknown routes `404`.

### Builds, summoner spells, skill order

`GET /api/{region}/champions/aram/{championId}/none?tier=emerald_plus`

- `region`: `global`, `EUW`, `KR`, … `tier`: `all`, `platinum_plus`, `emerald_plus`, …
- Mayhem has no build route (`aram_mayhem` is rejected here), so builds are normal ARAM. Use
  `global` at `emerald_plus`: Ashe had 7.0k games and Zilean 3.3k there (Ashe on EUW alone: 1.5k at
  Emerald+, 26.6k at all tiers).
- `data` keys: `summary`, `summoner_spells`, `core_items`, `mythic_items` (empty), `boots`,
  `starter_items`, `last_items`, `rune_pages`, `runes`, `skill_masteries`, `skills`,
  `skill_evolves`, `trends`, `game_lengths`, `counters`. Runes are not used (Mayhem has none).
- Each option has `play`, `win` and `pick_rate` (0–1):

```json
{
  "summoner_spells": [{ "ids": [4, 6], "win": 35351, "play": 66905, "pick_rate": 0.5483 }],
  "core_items": [{ "ids": [3032, 3085, 3031], "play": 11199, "win": 6446, "pick_rate": 0.118 }],
  "starter_items": [
    { "ids": [1038, 2003, 2003], "play": 40099, "win": 21951, "pick_rate": 0.3271 }
  ],
  "boots": [{ "ids": [3006], "play": 83557, "win": 45593, "pick_rate": 0.7568 }],
  "last_items": [{ "ids": [3085], "play": 62952, "win": 34865, "pick_rate": 0.5121 }],
  "skill_masteries": [{ "ids": ["W", "Q", "E"], "play": 65601, "win": 35346, "pick_rate": 0.7063 }],
  "skills": [
    {
      "order": ["Q", "W", "E", "W", "W", "R", "W", "Q", "W", "Q", "R", "Q", "Q", "E", "E"],
      "play": 31679,
      "win": 17377,
      "pick_rate": 0.3411
    }
  ],
  "summary": {
    "id": 22,
    "average_stats": { "play": 128287, "win_rate": 0.521, "pick_rate": 0.1249 }
  }
}
```

### Builds for other modes

The same route serves other modes: `GET /api/{region}/champions/{mode}/{championId}/{position}`
with `mode` `ranked` (Summoner's Rift), `aram` or `urf`, and `position` `top`, `jungle`, `mid`,
`adc` or `support` for `ranked` (`none` for the others; `ranked` with `none` answers 422 "The
position must be one of the following types"). `arena` is rejected ("Mode was invalid"). The data
has the same keys. `summary.positions` lists the roles the champion is played in (`name`,
`stats.role_rate`). `runes` has the rune builds: `primary_page_id` and `secondary_page_id` (the
two trees), `primary_rune_ids` (4: keystone and three more), `secondary_rune_ids` (2),
`stat_mod_ids` (3 shards), with `play`, `win` and `pick_rate`; in that order they are the nine
`selectedPerkIds` of a client rune page. Checked 2026-12-04 for Ashe (`ranked/22/adc`, `aram`, `urf`).

### Mayhem augments per champion

`GET /api/contents/stats/champions/{championId}/aram-augments`

- Every Mayhem augment the champion has data for (221 for Ashe, 197 for Zilean), ids are the
  client's Mayhem augment ids (1000+ in
  `cherry-augments.json`; all 221 found in the client's list).
- `tier` 0 (best) … 5, `performance` a 0–100 score, `popular` pick rate in percent. No win rate.

```json
{ "data": [{ "id": 2087, "tier": 0, "performance": 91.8, "popular": 1.37 }] }
```

### Mayhem champion tiers

`GET /api/contents/tiers?type=aram_mayhem` → 173 champions:
`{ "data": [{ "champion_id": 4, "id": 4, "tier": 1, "rank": 1 }] }`.

### Arena (checked 2026-12-22)

Same backend, no key. Rates are 0–1; placements are `total_place / play` (1 = first, 8 = last).

- `GET /api/global/champions/arena/{championId}`: `data.summary.average_stats` (`play`, `win`,
  `total_place`, `first_place`, `pick_rate`, `ban_rate`, `tier_data.{tier,rank}`), then
  `core_items`, `boots`, `prism_items` (rows of `ids` with the same counts), `skills`,
  `skill_masteries`, `augment_group` (`rarity` 1 silver / 4 gold / 8 prismatic, each with the top 15
  augments: `id`, `play`, `pick_rate` ...) and `synergies` (`champion_id` and counts). `starter_items`
  and `skill_evolves` are empty. Augment ids are the client's (`cherry-augments.json`); Arena's
  include ids above 1000, Mayhem's own have the internal name prefix `ARAM_`.
- `GET /api/global/champions/arena`: every champion with `average_stats.tier_data`; the ones
  without stats (`is_rip`, `average_stats: null`) are skipped.
- The page-level tier filter (`?tier=`) of the ARAM routes is not used here; `/api/contents/...`
  has no Arena augment list.
- Augments are shown by pick rate only (no augment win rates, see the rules above); the augment
  win and placement numbers in the response are not read.

### Not used

- `/api/{region}/champions/aram_mayhem/{id}/augments`: Arena augment ids mixed in (Deft as 22,
  not 1022) and Arena fields (`first_place`, `total_place`), plus win rates.
- `/api/{region}/champions/aram_mayhem_classic/{id}/none`: the "Classic-ish" variant queue (item
  ids 77xxxx), far fewer games.

## arammayhem.com

Open dataset under CC BY 4.0: `https://arammayhem.com/data/`. Credit "Data: arammayhem.com" with a
link in the README (the app's combo cards still link to each combo's page). The dataset's combos are the curated ones; the
players' (community) combos come from the site's combo index, below.

- Index: `/data/v1/index.json` (`latestPatch`, `releaseId`, file list). Files per patch
  (`/data/v1/26-23/…`) and `/data/v1/latest/…`, JSON and CSV: `champions`, `augments` (pick
  rates), `combos`, `items`.
- JSON files: `{ schemaVersion, attribution, source, license, licenseUrl, dataSource, meta,
fields, rows }`. Cache by `releaseId`.
- `combos.json`: 645 rows for 157 champions. `championId` is the Riot champion key (`TahmKench`,
  matches `alias` in the client's `champion-summary.json`; all 157 map). `augmentIds` are site
  slugs, 1–15 per combo (307 single-augment combos). `types` are editorial tags: `strong` 107,
  `god` 69, `trap` 40, `blackTech` 36, `entertainment` 28, `bug` 3. Names in 7 locales.

```json
{
  "comboId": 652,
  "championId": "Morgana",
  "augmentIds": [
    "ocean_soul",
    "mind_to_matter",
    "buff_buddies",
    "juiced",
    "overflow",
    "shrink_engine",
    "infinite_recursion"
  ],
  "augmentNames": [{ "en": "Ocean Soul", "zh-CN": "海洋龙魂" }],
  "types": [],
  "url": "https://arammayhem.com/combo/morgana-ocean-soul-652/"
}
```

- The editorial combo tier (S/A) and description are only in their MCP endpoint
  (`https://arammayhem.com/mcp`, `get_top_combos`), which has no data licence; not used.
- Slugs to client augment ids: match the English name (`nameTRA` in Community Dragon's
  `plugins/rcp-be-lol-game-data/global/default/v1/cherry-augments.json`, Mayhem ids 1000+) after
  lower-casing and dropping non-alphanumerics; else the internal name (`augmentNameId` without
  the `ARAM_` prefix, e.g. `ARAM_Quest_WoogletsWitchcap` for `quest_wooglets_witchcap`, whose
  English name drops "Quest:"). All 151 combo augments map this way, with no conflicts.

## arammayhem.com champion build pages (not part of the open dataset)

The player can choose arammayhem.com as the source on the Champion info page (setting
`championInfoSource`; the overlay follows it). Its data then comes from the open dataset's lists
(`champions.json`: Riot key -> page name; `augments.json`: slug and names in 7 languages;
`items.json`: item slug -> `gameItemId`; `combos.json`, with `slug`) and from the champion's build
page, `https://arammayhem.com/build/<slug>/` (about 500 KB of HTML, verified 2026-12-09, patch
26.23, for 8 champions). The pages are not covered by the data licence, which is why they are read
only when the player opens that champion, cached for a few hours and rate limited like the rest,
and why nothing is kept or sent anywhere. The Champion info page links the site. Parsed in
`src/main/stats/arammayhem-page.js` (regexes over the page's own markup, validated with zod; a page
with no data throws, so a layout change shows as "unavailable" rather than wrong numbers):

- Header: `<dt>Tier</dt><dd><span>S+</span><span>#7</span></dd>`.
- Augments: `<h3>Prismatic|Gold|Silver Augments</h3>`, then per augment `<a href="/augments/<slug>/">`
  with `data-recommendation-rank="rarity"` (`A+ · #11`) and `Appearance rate: 13.91%`. The augment
  win rate is not on the page, and nothing here reads one.
- Combos: `<article data-combo-ref="curated:<combo slug>">` with rating badge (`A`), tags and the
  `<p>` note; matched to the dataset's combos by slug.
- Builds: sections Skill Priority (`Q>E>W` groups, `Skill Sequence: Q W E ...` per path), Starting
  Items, Boots, Core Builds, Other completed items; rows are `/items/<slug>/` links followed by
  `Pick Rate` and `Win Rate` (build rates, not augments). No runes or summoner spells.
- Not read: partners, history, the per-augment descriptions on `/augments/<slug>/` pages.

### Community combos

`https://arammayhem.com/combo-index-data.json` is the file the site's own `/combo/` page loads
(schema 2, ~450 KB, about 940 combos: 525 community, the rest curated). Not part of the open
dataset and with no stated licence; it is one cached request (6 h) when a champion is opened, and
the combos link back to the champion's page. `cards[]` with `source: 'community'` have `id` (uuid),
`championId` (Riot key), `augmentId` + `extraAugmentIds` (site slugs; `augments[]` gives each one's
`name`/`englishName`), `comboName`, `description`, `upvoteCount`, `createdAt`. A champion's build
page does not list them (its `#community` block is empty) and `/combo/?champion=` is filtered in the
browser only. Shown on Champion info only, not in the overlay.
