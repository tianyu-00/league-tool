# Current plan: ARAM Mayhem (before M5)

Goal: for ARAM: Mayhem games, show the chosen champion's recommended augments (tier list by
rarity), build, summoner spells and skill order; import the spells and build into the client on
request; and during a game, recognise the offered augments from the screen and show their tier and
pick rate in an overlay.

Rules for this milestone:

- Never read or write the game's memory or files, and never inject into the game process. Screen
  capture of the display the game is on (only the card areas are read) and a separate overlay
  window are fine.
- No gameplay automation: imports happen in champ select, on a click (or an opt-in setting).
- No augment win rates anywhere (arammayhem.com reports that Riot asks developers not to publish
  them). Tiers, scores and pick rates only.
- Third-party stats follow the SGP rules: their own module, zod at the boundary, normalised shapes,
  cache and rate limiter, graceful failure. Credit the source wherever its data is shown.

## Data sources (checked 2026-12-03)

OP.GG's backend, `https://lol-api-champion.op.gg` (no key, no published terms or rate limits):

- Builds, spells, skill order: `/api/global/champions/aram/{championId}/none?tier=emerald_plus`
  (normal ARAM; Mayhem has no build route). Ignore runes. Global at Emerald+ keeps the sample large
  (Ashe: ~1.5k games on EUW alone at Emerald+, far more globally).
- Mayhem augments per champion: `/api/contents/stats/champions/{championId}/aram-augments`: all
  ~221 augments with `tier` (0 = best … 5), `performance` (0–100) and `popular` (pick rate %).
  Ids are the client's Mayhem augment ids (1000+ in `cherry-augments.json`).
- Mayhem champion tiers: `/api/contents/tiers?type=aram_mayhem` (`champion_id`, `tier`, `rank`).
- Not used: `/champions/aram_mayhem/{id}/augments` (Arena ids mixed in, win rates) and
  `aram_mayhem_classic` (a variant queue).

arammayhem.com: open dataset under CC BY 4.0 at `/data/v1/` (index at `/data/v1/index.json`,
per patch plus `latest/`). Used for curated combos: `combos.json`, 645 combos for 157 champions,
each with `championId` (Riot key), `augmentIds` (site slugs, 1–15 per combo), names in 7 locales
and editorial `types` (`strong`, `god`, `trap`, `blackTech`, `entertainment`, `bug`). The
editorial combo tier and description are only in their MCP endpoint (no data licence; ask them).
Credit: "Data: arammayhem.com" with a link. Also has champion and augment pick rates; no
per-champion augments or builds.

## Steps

0. [done] Discovery (results in `docs/stats-sources.md` and `docs/lcu.md`; one live Mayhem game
   on 2026-12-03: champ select works as expected, the Live Client Data API has no augments, so
   the overlay tracks taken augments from the screen). Planned: write the findings above into `docs/stats-sources.md` with real response samples;
   check on the live client: Mayhem queue id(s) in champ select (`/lol-champ-select/v1/session`,
   gameflow), setting summoner spells (`PATCH /lol-champ-select/v1/session/my-selection`), item
   sets (`/lol-item-sets/v1/item-sets/{summonerId}/sets`), and what the Live Client Data API
   (`https://127.0.0.1:2999`) reports in a Mayhem game.
1. [done] `src/main/stats/`: OP.GG client (fetch with timeout, zod schemas, normalised JSDoc shapes),
   cache per champion for a few hours, rate limiter. Normalised: build (spells, starting, core,
   boots, last items, skill order, each with pick rate and games), augments (client id, tier,
   score, pick rate), champion tiers. Tests with trimmed real fixtures.
   Also the arammayhem.com combos: fetch `combos.json` (cached 6 hours), and `mapCombos` matches
   them to the client: an augment by any of the site's seven names equal to the client's name
   (so any client language that the site covers works), else by the client's internal name (quest
   augments); Riot champion keys to champion ids. Combos with anything unmatched are dropped and
   counted. Live check: all 645 combos matched on a zh_CN client.
2. [done] Service and IPC: `getMayhemChampion(championId)` (build, augments, combos) and
   `getMayhemTiers()`, validated in main, typed errors as data. Augments are joined with the
   client's augment list for their rarity (names and icons already reach the renderer by id: the
   game-data names and `lcu-asset://augment/<id>`). A part that fails to load comes back null and
   named in `unavailable`; the others still show.
3. [done] Champ select: detect a Mayhem champ select and the player's current champion from LCU
   events; push it to the renderer (`window.api.getChampSelectState` / `onChampSelectChange`).
   Checked: all six champ selects recorded in step 0 parse to the client's own answer, and idle
   works in the app. Live (custom Mayhem game, real service on the real websocket): session
   `Create`/`Update`/`Delete` events arrive, the state follows `BAN_PICK` → `FINALIZATION` →
   `GAME_STARTING`, the champion appears, `queueId` is 3270, and the state ends via the phase
   safety net before the late `Delete`. Bench swaps were seen live (8 in 30 s, each one session `Update` the state
   followed exactly). A trade with a teammate was not.
4. [done] UI: a Champion info page (sidebar: Champion info) with a champion picker, showing the augment tier list (by rarity, icons with
   rarity borders, tier and pick rate), the champion's combos (augments, tag, link to the combo on
   arammayhem.com), build, spells and skill order; follows the champion during champ select.
   Credits ("Data: OP.GG", "Data: arammayhem.com") were moved to the README at the owner's request. Checked in the running app with Zilean
   at 900, 1280 and 1700 px: no console errors, no broken images, no horizontal overflow. The
   sidebar item shows a dot during a Mayhem champion select. Following the champion is a tested
   pure function (`followChampion`); seen live in step 9. Each build group shows the top few and "Show all N" for everything OP.GG lists (the data layer
   keeps up to 50 per group). Not shown: event augments (no rarity), the combos' tier and
   description (not in the open dataset), and OP.GG's game-length and patch-trend win rates.
5. [done] Import summoner spells in champ select: a "Use" button on each spell pair of the Mayhem
   page (shown only in a Mayhem champion select), plus an opt-in setting (off by default) that
   sets the most played pair by itself, once per champion, again after a swap. Only spells the
   client allows in Mayhem are offered or sent (Exhaust is not: normal ARAM data recommends it),
   Flash goes on the key chosen in Settings (D, F, or by default wherever the player has it), and
   nothing is sent after `GAME_STARTING`. Checked: unit
   tests (mutation-checked), IPC refusals and the setting in the running app. Live (custom Mayhem game, setting on): the
   `PATCH` changed the spells about a second after the champion was assigned and after each of
   two swaps, each time to the most played Mayhem-allowed pair (for one champion that skipped an
   Exhaust favourite), with Flash staying on F. The Use button sends the same call; its click was
   not separately attributed.
6. [done] Import the build as an item set (named after the app, replaced on each import): a button, plus
   an opt-in setting. `item-set-service`: reads the client's list, drops only sets titled
   "League Tool - ...", appends the new one (starting, core, boots, last items; Howling Abyss),
   writes the list back; refuses to write when the list cannot be read; imports are serialised.
   Tests mutation-checked. Live: the import added the set and left both of the player's sets
   identical (compared against a backup); a second import replaced it instead of adding another.
   Then deepened: top 3 starting and core options as blocks, all boots and last items, and a
   "varied blocks" setting (off by default) that skips reorderings of the same items. The automatic
   setting and the deeper layout are unit-tested only.
7. [mostly done] Augment recognition: capture the League window while an augment choice is on
   screen and match the offered augments. Decided from the screenshots (docs/augment-recognition.md):
   OCR on the name line (tesseract.js, restricted to the characters in augment names), not icons,
   because some augments share an icon. 19 of 19 cards read right on the six screenshots; a rare
   character (鞭挞) only came out right with the restriction. `src/main/vision` (layout, matching,
   OCR, window capture) and `augment-service` (opt-in setting, only in a Mayhem game, polls every
   3 s, reads once the cards have held still, again after a reroll). Unit-tested with synthetic
   screens; mutation-checked. Checked in Electron: window capture, BGRA order, cropping and the OCR
   worker all work in the main process (this found a real bug: Electron crops with x/y).
   Open: (a) a window capture takes 1 to 3 s here because Electron renders every open window; a
   persistent capture stream in a hidden window would be cheaper but is much more work, so the
   first version polls slowly; decide after a live game (FPS, how late the offer appears).
   (b) Live, fourth round (screenshots saved by the watcher): hovering a card hides the overlay (the
   game's tooltip covers the band checked; a second band above the description fixes it); the
   overlay blinked and showed single
   cards while the cards flip on a reroll, and 小蜜蜂！！！ was not read (the reader made digits of
   the marks); fixed (two empty pictures to clear, at least three cards, matching by letters).
   Live, third round: the scoreboard (Tab) was detected as cards, and 邦！ was read as 坚韧;
   fixed with a width check and a "no card is an augment" rule; then the owner's tighter strip
   (340 x 55 from y = 565) and free reading read every sample card, 邦！ included; the owner chose
   the full 20 MB model for its margin (docs/augment-recognition.md).
   Live: two custom Mayhem games, offers read correctly (names matched, rerolls re-read, the
   offer cleared on picking); an unknown card is now read again a few times. (c) Noticing which
   augment was picked is not done; decided: the player ticks taken augments by hand (in the overlay
   or the main window), no pick detection. (d) Packaging: `asarUnpack` for the OCR
   worker is set but the packaged app was not run.
8. [built; tried in a real Mayhem game: shows above the game, lined up with the cards. Feedback: too
   slow to appear, too slow to go away, text too big; first fixes: one picture is enough to show
   and to clear, pictures follow each other, the champion's data is loaded ahead of the first
   offer, text about 25% smaller. Remaining delay is the 1 to 3 s window capture (see
   docs/augment-recognition.md)] Overlay (decided with the owner; the design was mocked up on the
   owner's screenshots and changed three times before building): no side panel and no combo list. A transparent, click-through,
   always-on-top window over the display the game fills, which never takes focus. While the augment
   choice is on screen it puts a badge on each offered card that belongs to one of the player's
   champion's combos: the combo's tag (coloured by quality: god/strong green, fun/black tech
   yellow, trap red; the best tag when the augment is in several combos) and the partner augments'
   names. Cards that are in no combo stay plain. No ticking of taken augments and no pick
   detection (the combos' other augments are named, the player knows what they took). Card
   positions come from `src/main/vision/geometry.js`. The player's champion comes from champion
   select (a fallback for starting mid-game comes later). A setting turns the overlay off. Only
   exact when the game covers the display (borderless fullscreen); a smaller window is later work.
9. Live check in real Mayhem games: champ select view, both imports, recognition and overlay.

## Decision: names in the client's language

Champion, queue, item and spell names are shown as the client provides them (the client's
language, e.g. Chinese for `zh_CN`), so they match what the player sees in League. The app's own
labels stay English.

## Notes carried over

- Own region only: players on other regions cannot be looked up until their SGP hosts are verified.
- The region list is only confirmed for `EUW`; Chinese (Tencent) servers are out of scope.
- 429 responses from SGP were never seen.
- The cause of the occasional "Could not reach Riot's servers" error is unknown; requests are now
  retried once and the main process logs the cause code, so check the log when it happens again.
- Replays: the client keeps a deleted replay as watchable; the app works around it (see
  `docs/lcu.md`). Watching a replay and the download progress bar were not seen live.
- Optional: faster reconnect backoff (M1 saw 7–15 s).

## Done when

- Tests pass, lint and format are clean, `npm run build` works.
- Step 0 findings documented; live check (step 9) done in real Mayhem games.
- TODO.md boxes for this section checked, CHANGELOG bumped to 0.6.0, this file cleared.
