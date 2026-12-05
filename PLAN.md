# Current plan

No active plan. The ARAM Mayhem milestone shipped in 0.6.0 (see CHANGELOG.md); its data sources
and findings are in `docs/stats-sources.md` and `docs/augment-recognition.md`.

## M5: Post-game summary (started 2026-12-03)

Decided with the owner: a "Post-game" sidebar page that opens by itself when a game ends and can be
reopened later (last game of this run). Shows the result and the player's own stats, plus, for
ARAM: Mayhem, the augments taken with their OP.GG tier and pick rate for the champion. Data comes
from the client's end-of-game block (`docs/lcu.md`, "End of game"), not from match history.

Steps:

1. [done] Look at the real data: one custom Mayhem game saved to `local/eog/` (gitignored).
2. [done] `post-game-service`: on phase EndOfGame fetch the block (retry), normalise with zod, keep
   the last summary; IPC + preload. Tested, mutation-checked (team lookup).
3. [done] `PostGamePage`: result, stats, items and spells, augments with OP.GG tier and pick rate;
   opens by itself when a new game ends (not for one already there at load). Checked in the running
   app with the saved real block (renders, no overflow, tiers load); no dot in the sidebar, since it
   opens by itself.
4. [done] Charts: the client's game timeline (`docs/lcu.md`), `buildTimeline` (you / team average /
   enemy average per stat, kills-deaths-assists counted from the kill events), `LineChart` (SVG:
   crosshair, one tooltip for all series, legend, table view, arrow keys; colours checked with the
   dataviz validator on the app's surface) and a setting to turn the auto-open off. Checked in the
   running app with a made-up 10-player game around the real one (hover, switching stats, no
   overflow). Real multi-player timelines not seen yet (only a solo custom game).
   Not charted, on purpose: damage dealt, damage taken and healing over time. The client's timeline
   frames have none of them (gold, experience, level, CS and position only); the only per-minute
   field, `damageTakenPerMinDeltas` (10-minute steps), was empty in the one game seen; the totals
   are the tiles. Riot's public match timeline has them but we do not use that API. Come back if a
   matchmade game fills the field, or build a both-teams comparison of the totals.
5. Live check: the first real game end found the retry too short (fixed, 0.10.1) and the client
   stuck in `PreEndOfGame` (fallback to the match history record, 0.10.2, checked on the real
   record); the real
   timeline was checked against the game record. Still to see: the page opening by itself at a real
   EndOfGame and the `loading` state with the fix. Later: a matchmade game (XP, IP, remake, early surrender), both
   teams' table, a history of past games.

## M5: Champ select information view (started 2026-12-03)

Decided with the owner: a "Champ select" page that opens by itself (setting, on by default), both
teams where the client shows the players, each with rank, record in this mode (last 20 games), the
last 3 games, "often together" highlighting and a link to their history. Players the client hides
(`nameVisibilityType` not `VISIBLE`) and bots are only marked; nothing is looked up for them.

1. [done] Look at the real data (`docs/lcu.md`, "Champ select players"): custom Summoner's Rift
   with bots; the other team is HIDDEN with no ids.
2. [done] `champ-select-service` carries `players` (kind player / bot / hidden); a hidden player's
   ids are dropped. Mutation-checked.
3. [done] `ChampSelectPage`, `usePlayerProfiles` (rank + last 20 games via the existing calls,
   kept 5 minutes), `lib/champ-select.js` (mode record, last games, "often together" groups),
   sidebar item with a dot, auto-open with a setting. Checked in the running app with a fake
   roster built from real recent teammates (rows, ranks, records, hidden team, no overflow).
4. [mostly done] Live check (real matchmade Mayhem): human teammates came as `VISIBLE` with name and
   puuid, the other team `HIDDEN`; the page opened by itself and stayed. Not seen: the "often
   together" badge on a real roster, and how a player with a private history looks.

## M5: Current match page (decided with the owner, 2026-12-03)

The Champ select page becomes **Current match**: the same ten-player view, but it stays from the
champion select through the game and after it, until the next champion select starts (kept in
memory only). Layout from the owner's sketch: a grid of player cards, your team in the top row and
the other team below, 5 per row when there is room and wrapping to fewer on a narrower window.
Each card: icon, Riot ID, Solo and Flex rank; an overview of their last 20 games; their last 3
games in detail (summoner spells, augments if any, runes if any, KDA, items). Rules unchanged: only
players the client itself shows by name are looked up; hidden players and bots are only marked.

Steps:

1. [done, in-game part pending] `match-roster-service` (main): one roster that follows the match: the champion select players,
   then the game's players (the client's gameflow session lists both teams during a game; shape to
   be recorded), then both teams from the finished game (end-of-game block or match history
   record). Replaced when the next champion select starts. IPC + hook.
2. [done] Card grid page (`CurrentMatchPage`) with the sketch's content; auto-open stays at champ
   select start. Checked in the running app with a fake roster built from real teammates: 5 per
   row, ranks, overviews, last 3 games with spells, items, augments or runes.
3. [done] In game: recorded the gameflow session during a real game (`docs/lcu.md`): both teams
   with champions and ids but no names. The roster takes the champions (your team keeps its
   names, the other team is champion only); no ids of the other team are used. Tested, checked
   on the real session. 4. [done] Names in game: the game's own Live Client Data player list names everyone once loading
   passes (checked on a real recording: 10 of 10, champions matched by English key). Used only for
   players the game names; a player hiding their name (no tag, or just the champion's name) stays
   unnamed. Not seen: a streamer-mode player in the list, and the whole sequence live in the app
   (champion select, in game with names, after).

## Automation tools (started 2026-12-04, at the owner's request)

Lobby-side helpers, each an opt-in setting under Settings > Automation, none acting in the game.

1. [done, not seen live] Accept the match automatically (`auto-accept-service`).
2. [done] An Automations button in the title bar with a switch for each automation
   (`lib/automations.js` lists them; a new automation is a new row there).
3. [done, not seen in a real champion select] The build automations (spells, item set, runes)
   work in every mode OP.GG has data for, not only ARAM: Mayhem (`@shared/modes.js`): Summoner's
   Rift by role, ARAM, URF, Mayhem (ARAM data, no runes). Rune write checked live and restored.
4. [done] Champion info is mode-aware (switch for Mayhem, ARAM, Summoner's Rift with a role, URF;
   follows the champion select's champion, mode and role; runes panel with Use buttons).
5. [done, not seen in a real game] Honor a teammate (random, not a bot; Heart/Cool/Shot caller) and
   back to the lobby (Play again after a delay) (`after-game-service`, 0.18.0). The ballot's
   `honorType` values and the phase it fills in are unverified (`docs/lcu.md`).
6. [done, not run on a real queue] Start the next match (`auto-queue-service`, 0.21.0): only in the
   lobby after a game, as the member who may start, when the client says the lobby can start, once
   per lobby, after a delay. The owner chose no limit on games in a row. Endpoint and field names
   were checked on the client; the POST itself was not run.

## Rewards page (started 2026-12-04, at the owner's request)

A "Rewards" sidebar page: one list of everything the client holds for the player to claim (rewards
to pick, missions to collect, event hub) with filters (All, Rewards, Missions, Event hub), a Claim
button per row and Claim all. A reward that offers more than it allows lets the player choose;
the others are claimed whole. Nothing is claimed by itself, only by a click on Claim.

- [done, claims seen working on the real client 2026-12-04] `reward-service`, IPC `rewards:list` / `rewards:claim`,
  `RewardsPage` (`docs/lcu.md`, "Rewards"). Grants claimed one by one and all together; the event row cleared with them.
- Missions are unverified (none were claimable). The event row lists what waits (options in the
  `Unselected` state of the track and bonus items).

## Bench panel (started 2026-12-05, at the owner's request; the start choice added the same day)

For ARAM and ARAM: Mayhem champion selects, a Bench panel on the Current match page: your champion
and the bench champions with a Swap button each (Mayhem also shows the tier). Manual only: the
owner chose no auto-swap and no tier-based picking.

- The start of the champion select offers 2 or 3 champions (`subset-champion-list`); the panel
  shows them with a Pick button (`pick-service`, `pickPending`/`choices` in the state), then the
  bench. The owner reported the pick and the swaps worked as expected (2026-12-05).
- [done, swaps worked in the owner's custom games] `bench` in the champ select state,
  `bench-service`, IPC `bench:swap`, `BenchPanel` (`docs/lcu.md`, "Bench swap").

## Update check (2026-12-05, at the owner's request)

The app reads the latest GitHub release of its repository (`REPO` in `app-info.js`) at startup (a
setting, on by default) and from a button in Settings > About, and tells the player when a newer
version exists, with a link to the release page. No download or install by itself (the owner chose
a notice and a link). `docs/releases.md` has what the app asks and how to publish a release.

- [done, seen live] `update/` (version compare, GitHub client), `update-service`, the Settings
  rows, a dot on Settings. The check read the owner's published release (v0.27.0) and said "Up to
  date". The "available" state was not seen yet: it needs a release newer than the running app.
- Releases are made by pushing to the `publish` branch (`.github/workflows/release.yml`, 0.28.0).
  The workflow itself has not run yet (it needs a push): its steps were run by hand and the
  workflow file parses; the first `publish` push is its real test.

Open items carried over:

- The Home page is the former Match history page (renamed 0.12.10). The M5 "Profile and stats views"
  item is covered by it: anything more about a player is added to Home when it is wanted, not as a
  new page.
- A Log page (the owner wants a dedicated page for it): app events shown in the app, and a log
  file so an installed copy keeps them. First events to record: the after-game phases the client
  goes through, the fallback to the match history record being used (and for which game), and
  which source a post-game summary came from. Today only "no end-of-game numbers" is logged, to
  the console.
- Packaging: `asarUnpack` for the text recogniser is set, but check the packaged app reads augments.
- Augment offers of 1 or 2 cards were never seen and are ignored.
- Starting the app mid-game has no champion, so the overlay shows nothing.
- Windowed (not borderless) games are not supported by the overlay.
- A normal-game mode for the Champion info page.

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
- Optional: faster reconnect backoff (M1 saw 7-15 s).
