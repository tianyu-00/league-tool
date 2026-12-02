# Current plan: M4 — Match history

Goal: a Match history page where the player can look up anyone on their own region by Riot ID
(`Name#TAG`, defaulting to themselves), see that player's rank and a paginated list of recent
games, and open a game to see both teams. Home's "Recent games" shows the player's own last few
games from the same data.

Builds on M3: SGP match history (player platform edge, RSO token) with the cache and rate limiter.
Own region only (see `docs/sgp.md`).

## Steps

0. Discovery on the live client (scratchpad scripts; LCU first, a few spaced SGP requests). Record
   findings in `docs/lcu.md` / `docs/sgp.md`. Candidates, all unverified:
   - Riot ID -> puuid through the LCU: `/lol-summoner/v1/alias/lookup?gameName=&tagLine=` or
     `/lol-summoner/v1/summoners?name=<name#tag>`. Shape, not-found behaviour.
   - Another player's summoner record and rank: `/lol-summoner/v2/summoners/puuid/{puuid}` and
     `/lol-ranked/v1/ranked-stats/{puuid}` (same shape as the player's own ranked stats?).
   - Match participant fields actually needed: Riot ID (`riotIdGameName` / `riotIdTagline`),
     `championId` / `championName`, `teamId`, `win`, KDA, CS, gold, damage, `item0`–`item6`,
     `summoner1Id` / `summoner2Id`, runes, `champLevel`, position. Paging with `startIndex` /
     `count` past the first page, and what the end of history looks like.
   - Icons from the client's game data for champions, items, summoner spells and rune styles:
     which `/lol-game-data/assets/...` paths and JSON lists map ids to images.
   - Queue names (`/lol-game-queues/v1/queues` or a static map) and the client locale: the client
     reports `zh_CN`, so names from the LCU may be Chinese. Decide what language to show.
1. `src/main/sgp`: extend the match history schema from the summary to full games: per game the
   queue, start time, duration and both teams; per participant the fields from step 0. Zod at the
   boundary, normalised JSDoc types. Test with a trimmed real-shape fixture.
2. Player lookup (`src/main/services/player-service.js`): parse and validate a Riot ID, resolve it
   through the LCU, return `{ puuid, gameName, tagLine, level, profileIconId }` or a typed
   not-found. Test Riot ID parsing (spaces, unicode names, missing tag, too long).
3. Ranked info for any player through the LCU, reusing the M2 ranked parser.
4. Icons: extend the `lcu-asset://` protocol with `champion/<id>`, `item/<id>`,
   `summoner-spell/<id>` and `rune-style/<id>`, mapping ids to game-data paths from cached LCU
   lists. Still a whitelist of kinds with numeric ids. Test refusals and the id -> path mapping.
5. Match history service and IPC: `lookupPlayer(riotId)`, `getPlayerRanked(puuid)`,
   `getMatchHistory(puuid, { start, count })`, all validated in main and returning typed errors as
   data (like `settings:update`). Pages go through the SGP cache, so paging back is free.
6. UI:
   - Enable the Match history nav item. Page: Riot ID search box (empty = yourself), player
     header (icon, name, level, rank emblems), list of games, "Load more" for the next page.
   - Game row: champion icon, win/loss, queue, KDA, CS, items, spells, duration, time ago.
   - Game detail: both teams with each player's champion, Riot ID, KDA, CS, damage, gold, items;
     clicking a player opens their history.
   - Home "Recent games": the player's last 5 games with the same row component; clicking opens
     the Match history page.
   - Loading, empty ("no games found") and error states in plain words.
7. Live check: own history and paging, looking up another player, opening a game, clicking through
   to a player from a game, not-found Riot ID, client logout mid-way.

## Notes

- Own region only: players on other regions cannot be looked up until their SGP hosts are verified.
- Every request goes through the M3 cache and rate limiter; "Load more" fetches one page at a time.
- Carried over: the region list is only confirmed for `EUW`; Chinese (Tencent) servers are out of
  scope; 429 responses were never seen; optional faster reconnect backoff (M1 saw 7–15 s).

## Done when

- Tests above pass, lint and format are clean, `npm run build` works.
- Step 0 findings are documented; live check (step 7) done on a real client.
- TODO.md M4 boxes checked, CHANGELOG bumped to 0.5.0, this file cleared.
