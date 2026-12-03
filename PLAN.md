# Current plan: M4 — Match history

Goal: a Match history page where the player can look up anyone on their own region by Riot ID
(`Name#TAG`, defaulting to themselves), see that player's rank and a paginated list of recent
games, and open a game to see both teams. Home's "Recent games" shows the player's own last few
games from the same data.

Builds on M3: SGP match history (player platform edge, RSO token) with the cache and rate limiter.
Own region only (see `docs/sgp.md`).

## Steps

0. [done] Discovery on the live client; findings in `docs/lcu.md` and `docs/sgp.md`. Summary:
   - Riot ID lookup: `/lol-summoner/v1/summoners?name=<name%23tag>` (full record, 404 when
     unknown). `alias/lookup` answers unknown names with empty strings, so it is not used.
   - Another player's rank: `/lol-ranked/v1/ranked-stats/{puuid}`, same shape as the player's own.
   - Match participants carry every planned field, including `riotIdGameName` / `riotIdTagline`.
     Modes without runes (e.g. queue 2400) report zero perks and `teamPosition: ''`.
   - Paging: pages do not overlap; past the end the response is `{ games: [] }`, so scroll loading
     stops when a page comes back short.
   - Icons and names come from the game-data lists; names are in the client's language.
1. [done] `src/main/sgp`: extend the match history schema from the summary to full games: per game the
   queue, start time, duration and both teams; per participant the fields from step 0. Zod at the
   boundary, normalised JSDoc types. Test with a trimmed real-shape fixture.
2. [done] Player lookup (`src/main/services/player-service.js`): parse and validate a Riot ID, resolve it
   through the LCU, return `{ puuid, gameName, tagLine, level, profileIconId }` or a typed
   not-found. Test Riot ID parsing (spaces, unicode names, missing tag, too long).
3. [done] Ranked info for any player through the LCU, reusing the M2 ranked parser.
4. [done] Icons: extend the `lcu-asset://` protocol with `champion/<id>`, `item/<id>`,
   `summoner-spell/<id>` and `rune-style/<id>`, mapping ids to game-data paths from cached LCU
   lists. Still a whitelist of kinds with numeric ids. Test refusals and the id -> path mapping.
5. [done] Match history service and IPC: `lookupPlayer(riotId)`, `getPlayerRanked(puuid)`,
   `getMatchHistory(puuid, { start, count })`, all validated in main and returning typed errors as
   data (like `settings:update`). Pages go through the SGP cache, so paging back is free.
6. [done] UI:
   - Enable the Match history nav item. Page: Riot ID search box (empty = yourself), player
     header (icon, name, level, rank emblems), list of games that loads the next page by itself
     when scrolled near the bottom (no button), with an end-of-history note.
   - Game row: champion icon, win/loss, queue, KDA, CS, items, spells, duration, time ago.
   - Game detail: both teams with each player's champion, Riot ID, KDA, CS, damage, gold, items;
     clicking a player opens their history.
   - Home "Recent games": the player's last 5 games with the same row component; clicking opens
     the Match history page.
   - Loading, empty ("no games found") and error states in plain words.
7. [done] Live check: own history and paging, looking up another player, opening a game, clicking
   through to a player from a game, not-found Riot ID, client logout mid-way (2026-12-03: all
   pass; logging out and back in closed other players' tabs, fixed to keep them for the same
   account).

8. [done] Detailed stats: keep more per-player fields from the match data (verified on the live
   client: about 150 fields per participant). Combat: first blood kill/assist, double to penta
   kills, killing sprees, largest spree, largest multi-kill, longest time alive, largest critical
   strike, time dead. Damage: physical/magic/true to champions, total dealt, taken, self
   mitigated, healing, shielding on teammates, crowd control time, damage to buildings and
   objectives. Vision: vision score, wards placed/killed, control wards bought. Gold and
   objectives: gold earned/spent, turret and inhibitor takedowns, objectives stolen. Lenient zod
   (missing = 0) like the other fields. Test with the real-shape fixture.
9. [done] Game detail tabs: "Overview" (today's team tables) and "Details" (one column per player, one
   row per stat, grouped Combat / Damage / Vision / Gold & objectives, players' champion icons as
   column headers, best value per row highlighted).
10. [done] Replays through the LCU (`/lol-replays/v1/...`, verified: metadata per game with `state`
    `download`/`downloading`/`watch`/`incompatible`/`missingOrExpired`…, configuration,
    `rofls/path`): a replay service with `getReplay(gameId)`, `downloadReplay(gameId)`,
    `watchReplay(gameId)`, `openReplaysFolder()`; game ids validated in main; progress pushed while
    downloading. Not available in game, for other patches, or when the client disables replays.
11. [done] Replay UI in the game detail: Download (with progress), Watch, or the reason it is unavailable;
    a button to open the replays folder. Live check with a recent game.

## Decision: names in the client's language

Champion, queue, item and spell names are shown as the client provides them (the client's
language, e.g. Chinese for `zh_CN`), so they match what the player sees in League. The app's own
labels stay English.

## Notes

- Own region only: players on other regions cannot be looked up until their SGP hosts are verified.
- Every request goes through the M3 cache and rate limiter; scroll loading fetches one page at a time.
- Carried over: the region list is only confirmed for `EUW`; Chinese (Tencent) servers are out of
  scope; 429 responses were never seen; optional faster reconnect backoff (M1 saw 7–15 s).

## Done when

- Tests above pass, lint and format are clean, `npm run build` works.
- Step 0 findings are documented; live check (step 7) done on a real client.
- TODO.md M4 boxes checked, CHANGELOG bumped to 0.5.0, this file cleared.
