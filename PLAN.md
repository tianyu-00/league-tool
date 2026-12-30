# Current plan

No active plan. The ARAM Mayhem milestone shipped in 0.6.0 (see CHANGELOG.md); its data sources
and findings are in `docs/stats-sources.md` and `docs/augment-recognition.md`. What is left is in
TODO.md (the release polish of M6, the Log page) and the open items near the end of this file.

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
   record); the real timeline was checked against the game record. Seen since (2026-12-05): the
   page opening by itself after real games. In the games watched that day the client went
   `PreEndOfGame` -> `Lobby` with no `EndOfGame`, so the match history record is the usual source.
   Later: a matchmade game's XP and IP, a remake or early surrender, both teams' table, a history
   of past games.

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
   puuid, the other team `HIDDEN`; the page opened by itself and stayed. Not seen: how a player
   with a private history looks. "Often together" needs 3 shared games by default (0.24.0), a
   setting from 2 to 10.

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

1. [done, works (owner)] Accept the match automatically (`auto-accept-service`), with a delay
   setting (0 to 8 s, decimals allowed). The client keeps playing its own match-found sound; that
   is the client's, not something the app can stop.
2. [done] An Automations button in the title bar with a switch for each automation
   (`lib/automations.js` lists them; a new automation is a new row there).
3. [done, seen in real Mayhem champion selects (owner), Summoner's Rift not seen] The build
   automations (spells, item set, runes)
   work in every mode OP.GG has data for, not only ARAM: Mayhem (`@shared/modes.js`): Summoner's
   Rift by role, ARAM, URF, Mayhem (ARAM data, no runes). Rune write checked live and restored.
4. [done] Champion info is mode-aware (switch for Mayhem, ARAM, Summoner's Rift with a role, URF;
   follows the champion select's champion, mode and role; runes panel with Use buttons).
5. [done, seen in real games 2026-12-05] Honor a teammate (random, not a bot; a vote for every vote
   the client gives (a game with 3 votes used all 3); Heart/Cool/Shot caller) and back to the lobby (Play again after
   a delay) (`after-game-service`, 0.18.2). The vote went out within a second (0.4 to 0.8 s) of the
   ballot appearing in `PreEndOfGame`, and the return followed. Delays for both are typed in (0 to 35 and
   0 to 30 s). Only `HEART` was seen; `COOL` and `SHOTCALLER` are unverified (`docs/lcu.md`).
6. [done, not run on a real queue] Start the next match (`auto-queue-service`, 0.21.0): only in the
   lobby after a game, as the member who may start, when the client says the lobby can start, once
   per lobby, after a delay. The owner chose no limit on games in a row. Endpoint and field names
   were checked on the client; the POST itself was not run. This is the first thing to try on a
   real queue.
7. [done] The title bar panel is a compact list, one line each, grouped by when the automation
   acts (Match found, Champion select, In the game, After the game); what it does shows on hover
   or keyboard focus. Settings shows the same switches with their options (delays, honor type,
   Flash key) as sub-settings, greyed out while the parent is off.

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
- The client's own screen greys the bench for about 3 s after a swap. Its session has no field for
  that and its server did not refuse faster swaps from the app (0.16 to 0.4 s apart in a custom
  game). The owner chose not to imitate the cooldown.
- [done, swaps worked in the owner's custom games] `bench` in the champ select state,
  `bench-service`, IPC `bench:swap`, `BenchPanel` (`docs/lcu.md`, "Bench swap").

## Update check (2026-12-05, at the owner's request)

The app reads the latest GitHub release of its repository (`REPO` in `app-info.js`) at startup (a
setting, on by default) and from a button in Settings > About, and tells the player when a newer
version exists, with a link to the release page. No download or install by itself (the owner chose
a notice and a link). `docs/releases.md` has what the app asks and how to publish a release.

- [done, seen live] `update/` (version compare, GitHub client), `update-service`, the Settings
  rows, a dot on Settings. The check read the owner's published releases: it said "Up to date" on
  the current version and "Version 0.28.0 is available" with a Download button when the owner ran
  it as 0.27.1.
- Releases are made by pushing `main` to the `publish` branch (`.github/workflows/release.yml`,
  `docs/releases.md`). It ran for the first time on 2026-12-05: v0.28.0 was published in about 2.5
  minutes with `League-Tool-Setup-<version>.exe` and `League-Tool-<version>-portable.zip`. v0.27.0
  was made by hand. The builds are unsigned (Windows SmartScreen warns) and use the default
  Electron icon.

## Debug mode and the Log page (2026-12-05, at the owner's request)

Debug mode records what the app sends and receives and why the automations act, to a Log page and a
file (`docs/debug-log.md`). Decided with the owner: nothing is recorded unless debug mode is on;
when on, the League client's requests and events with their bodies and payloads, the automations'
reasoning, the page's calls and the remote requests ("what was sent, what was received").

- [done] `debug/` (logger with a memory list and a rotating file, redaction, a traced `fetch`),
  hooks in the League client, its event stream, the remote clients, the IPC and the automations;
  `LogPage`, a Debug marker in the title bar, the setting.
- Seen live (the League client running): off records nothing and creates no folder; on records
  League client requests, GitHub, the page's calls and the automations; the lockfile password and
  every JWT-looking string were absent from memory and the file. The first live run found the
  client's session-token event carrying the token as a bare string, which key-based hiding missed;
  it is now hidden by pattern and by address (tests). That event was not seen again in the later
  runs, so the live check of that exact fix is not done.
- Not seen: a whole champion select and game recorded, and how the file behaves at its 5 MB rotation
  in real use (the rotation is tested).

## Dodge: tried and removed (2026-12-05)

A Dodge button on the Current match page was built, tested live and then removed (the repo is back
at the state before it). What was found, for the next time the question comes up:

- The champion select session says whether it can be left: `showQuitButton`. It is `true` in a
  custom game and `false` in a matchmade ARAM: Mayhem (queue 2400).
- `POST /lol-lobby-team-builder/champ-select/v1/session/quit` leaves a custom game's champion select
  and returns to the lobby (no penalty). In a matchmade ARAM: Mayhem it answers 400 "Current champ
  select does not allow quitting".
- `POST /lol-lobby/v1/lobby/custom/cancel-champ-select` also ends a custom game's champion select
  but closes the whole lobby (main menu, stale "looking for a match" banner).
- `POST /lol-gameflow/v1/session/dodge` answers "accepted", but the client's log says "Received
  invalid dodge data" and nothing happens (a valid body is the client's own dodge notification, a
  local record, not a request to leave).
- The older `POST /lol-login/v1/session/invoke` (LCDS `quitV2`) answers 404 on client 16.23, in a
  champion select too. A `service-proxy-async-requests` route exists; its body is unknown.
- The client's own log (`Logs/LeagueClient Logs`) records the effects ("Detected PARTY dodge",
  "Detected STRANGER dodge" when someone else leaves) but not the requests its own screens make.
- Nothing the client offers lets a matchmade ARAM: Mayhem champion select be left. Other matchmade
  queues were not tried.

Open items carried over:

- The Home page is the former Match history page (renamed 0.12.10). The M5 "Profile and stats views"
  item is covered by it: anything more about a player is added to Home when it is wanted, not as a
  new page.
- Packaging: `asarUnpack` for the text recogniser is set, but the installed app was never run to
  check it reads augments (the installer is built by the release workflow).
- Missions in the Rewards page were never claimable to test; the Event hub's own claim call never ran
  by itself (claiming the rewards cleared it first).
- The typed-in champion picker has no typo tolerance.
- A both-teams damage and healing comparison for the Post-game page.
- Augment offers of 1 or 2 cards were never seen and are ignored.
- Starting the app mid-game has no champion, so the overlay shows nothing.
- Windowed (not borderless) games are not supported by the overlay.

## Item advice with an AI model (branch `feature/ai-item-suggestions`, 2026-12-29, owner's request)

Experimental, off by default. In a game, Gemini (player's own key) suggests up to three items from the
Live Client Data API's picture of the game; shown in the overlay (side panel, only while a key such as Tab is held).
Design, data checked on a real game, limits and what is unverified: `docs/item-advice.md`.
Not yet run against the real Gemini API or in a live game; not merged or released.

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
