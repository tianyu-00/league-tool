# SGP reference

How Riot's Service Gateway Platform (SGP) behaves for this app, as verified against a live Windows
client (EUW, 2026-12-02). SGP is undocumented and can change without notice; re-check after
client updates. Code will live in `src/main/sgp/`.

All requests below are read-only and use normal TLS verification. Tokens are secrets: never log
them, never send them to the renderer, and only send them to the SGP hosts listed here.

## Hosts

Read the hosts from the client's config through the LCU instead of hard-coding them:

| Config key (LCU)                                                                   | EUW value                         | Serves          |
| ---------------------------------------------------------------------------------- | --------------------------------- | --------------- |
| `/lol-client-config/v3/client-config/lol.client_settings.league_edge.url`          | `https://euw-red.lol.sgp.pvp.net` | summoner lookup |
| `/lol-client-config/v3/client-config/lol.client_settings.player_platform_edge.url` | `https://euc1-red.pp.sgp.pvp.net` | match history   |

- `league_edge` is per region (`euw`). `player_platform_edge` is per cluster (`euc1`, not
  `euw`), so it cannot be derived from the region name.
- The config also has `lol.client_settings.match_history = { gamhs: { enabled }, player_platform_edge: { enabled } }`:
  match history is the game-agnostic match history service on the player platform edge.
- Calling a route on the wrong host returns `403 text/plain "RBAC: access denied"`.

## Platform id

- `/lol-chat/v1/me` -> `platformId` (`EUW1`). Lowercased (`euw1`) in summoner-ledge paths.
- `/riotclient/region-locale` -> `region` (`EUW`).
- `/lol-platform-config/v1/namespaces/LoginDataPacket/platformId` does not exist (404).

## Tokens (via the LCU)

| LCU endpoint                                  | Value                                                           | Lifetime       |
| --------------------------------------------- | --------------------------------------------------------------- | -------------- |
| `/entitlements/v1/token` -> `accessToken`     | RSO access token (JWT, `iss https://auth.riotgames.com`)        | 60 min (`exp`) |
| `/entitlements/v1/token` -> `token`           | entitlements token (JWT)                                        | no `exp`       |
| `/lol-league-session/v1/league-session-token` | session token (JWT string, `iss https://session.gpsrv.pvp.net`) | 10 min (`exp`) |
| `/lol-rso-auth/v1/authorization/access-token` | same RSO access token, plus `expiry` and `scopes`               | 60 min         |

- Expiry comes from the JWT `exp` claim (decoded without verifying). The session token is
  short-lived: refresh it from the LCU shortly before `exp`.
- The session token changes over time and is also pushed as a websocket event on
  `/lol-league-session/v1/league-session-token`.

## Endpoints

| Endpoint                                                                               | Host                   | Token      | Result |
| -------------------------------------------------------------------------------------- | ---------------------- | ---------- | ------ |
| `GET /match-history-query/v1/products/lol/player/{puuid}/SUMMARY?startIndex=0&count=N` | `player_platform_edge` | RSO access | 200    |
| same, session token                                                                    | `player_platform_edge` | session    | 403    |
| same on `league_edge`, any or no token                                                 | `league_edge`          | any        | 403    |
| `GET /summoner-ledge/v1/regions/{platformId lowercase}/summoners/puuid/{puuid}`        | `league_edge`          | session    | 200    |

### Match history response

`{ games: [ { metadata, json } ] }`

- `metadata`: `product, tags, participants, timestamp, private, data_version, info_type, match_id`.
- `json`: `endOfGameResult, gameCreation, gameDuration, gameEndTimestamp, gameId, gameMode,
gameModeMutators, gameName, gameStartTimestamp, gameType, gameVersion, mapId, participants,
platformId, queueId, seasonId, teams, tournamentCode`.
- `json.participants`: 10 entries of ~156 fields each (`championId`, `championName`, `champLevel`,
  `assists`, `challenges`, ping counts, `PlayerScore0..11`, …).
- `json.teams`: 2 entries with `bans, objectives, teamId, win`.
- `json.gameDuration` is in seconds; `json.gameCreation` is ms since epoch.
- Participant fields used for match history: `puuid`, `riotIdGameName`, `riotIdTagline`,
  `championId`, `championName`, `champLevel`, `teamId`, `win`, `kills`, `deaths`, `assists`,
  `totalMinionsKilled`, `neutralMinionsKilled`, `goldEarned`, `totalDamageDealtToChampions`,
  `visionScore`, `item0`–`item6`, `summoner1Id`, `summoner2Id`, `perks`, `teamPosition`,
  `playerSubteamId` (Arena).
- Participants carry about 150 fields. Also used, for the game detail's stats table (all
  verified non-zero in real games): `firstBloodKill`, `firstBloodAssist`, `doubleKills`–
  `pentaKills`, `killingSprees`, `largestKillingSpree`, `longestTimeSpentLiving`,
  `totalTimeSpentDead`, `largestCriticalStrike`, `physical|magic|trueDamageDealtToChampions`,
  `totalDamageDealt`, `totalDamageTaken`, `damageSelfMitigated`, `totalHeal`,
  `totalHealsOnTeammates`, `totalDamageShieldedOnTeammates`, `timeCCingOthers`,
  `damageDealtToBuildings`, `damageDealtToObjectives`, `wardsPlaced`, `wardsKilled`,
  `visionWardsBoughtInGame`, `goldSpent`, `turretTakedowns`, `inhibitorTakedowns`,
  `objectivesStolen`. ARAM modes report 0 for all ward fields.
- Summoner spells: Hextech ARAM (queue 2400) has no `summoner1Id`/`summoner2Id`; the spell ids are
  in `spell1Id`/`spell2Id` instead (in Summoner's Rift data `spell1Casts` etc. are ability casts).
  Augments: `playerAugment1`–`playerAugment6` (0 when unused; four per player in queue 2400).
- `perks`: `{ statPerks, styles: [{ description: 'primaryStyle' | 'subStyle', style,
selections: [{ perk, var1–3 }] }] }`. Modes without runes (e.g. queue 2400) report all zeros;
  `teamPosition` is `''` outside Summoner's Rift.
- `teams[].objectives`: `baron, champion, dragon, horde, inhibitor, riftHerald, tower, voidGator`.
- Paging: `startIndex`/`count` pages do not overlap; past the end the response is `{ games: [] }`.
- Queue filter: `&tag=q_<queueId>` returns only that queue's games, paged the same way and
  reaching games older than any unfiltered page (verified for 400, 420, 440, 450, 2400). Each
  game's `metadata.tags` lists e.g. `["normal", "q_2400", "_prefix"]`.

### Summoner response

`{ id, puuid, accountId, name, internalName, profileIconId, level, expPoints, levelAndXpVersion,
revisionId, revisionDate, lastGameDate, nameChangeFlag, unnamed, privacy, expToNextLevel }`

## Errors

- Missing token, wrong token type, or route not on this host: `403 text/plain "RBAC: access
denied"`. A missing token is **403, not 401**, so an expired token most likely is too. Treat
  403 as "maybe the token": refresh once and retry once, then report.
- Unknown puuid on match history: `200` with `{ games: [] }`, not 404.
- Rate limiting (429 / `Retry-After`) was not provoked on purpose. No rate-limit headers were
  seen on normal responses. Handle 429 defensively and keep request rates low.
- Responses carry `x-riot-edge-trace-id`; useful in error reports, not a secret.

## Not verified

- Hosts for other regions (needed for a region override): only the client's own region's hosts
  are available from its config.
- Behaviour with an expired token (inferred from the missing-token case above).
- 429 responses and their headers.
