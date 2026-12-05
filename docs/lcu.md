# LCU reference

How the local League client API (LCU) behaves, as verified against a live Windows client
(EUW, 2026-12-02). Re-check after major client updates. Code lives in `src/main/lcu/`.

## Credentials

- Lockfile: `<install dir>\lockfile`, default install dir `C:\Riot Games\League of Legends`.
  Format `LeagueClient:<pid>:<port>:<password>:https`, no trailing newline. It can be read while
  the client holds it.
- The pid in the lockfile is the `LeagueClient.exe` process. A lockfile whose pid is no longer
  running is a leftover from a crash and is skipped.
- `C:\ProgramData\Riot Games\Metadata\league_of_legends.live\league_of_legends.live.lockfile`
  exists but is empty; ignore it.
- Fallback: the `LeagueClientUx.exe` command line has `--app-port`, `--remoting-auth-token`,
  `--install-directory`, `--app-pid` and `--region`. Each argument is quoted whole
  (`"--install-directory=C:\Riot Games\League of Legends"`). Reading it via PowerShell CIM takes
  ~0.5 s, so it is only used as a fallback.
- The command line also carries Riot Client tokens. **Never log it.**
- `--remoting-auth-token` differs from the lockfile password, but the LCU accepts both.

## REST

- `https://127.0.0.1:<port>`, basic auth `riot:<password>`.
- The certificate chains to a Riot root CA (`SELF_SIGNED_CERT_IN_CHAIN`). Verification is relaxed on
  the LCU agent only. Pinning that root CA would be a possible hardening.
- Errors come back as `{ errorCode, httpStatus, message }`, e.g. 404 `Invalid URI format`.
- `/riotclient/region-locale` returns `{ region: 'EUW', webRegion: 'euw', locale, webLanguage }`.

## Websocket

- `wss://127.0.0.1:<port>`, subprotocol `wamp`, same basic auth.
- First message is a welcome frame `[0, sessionId, 1, server]`.
- Subscribe with `[5, "OnJsonApiEvent"]`. Events arrive as text frames
  `[8, "OnJsonApiEvent", { uri, eventType, data }]`, `eventType` is `Create`/`Update`/`Delete`, and
  `Delete` carries `data: null`.
- Volume is high: ~150 distinct URIs within a few minutes of creating and leaving a lobby, mostly
  client config, settings and chat. Filter by URI prefix.
- Useful events: `/lol-gameflow/v1/gameflow-phase` (string, e.g. `Lobby`/`None`),
  `/lol-gameflow/v1/session`, `/lol-lobby/v2/lobby`, `/lol-summoner/v1/current-summoner/...`,
  `/lol-league-session/v1/league-session-token` (likely relevant to SGP auth).

## Client restart

- The lockfile is removed on exit and rewritten on launch with a new port and password.
- The new lockfile appears several seconds before the LCU accepts connections, so the first
  connects are refused. The connection retries with backoff (1, 2, 4, 8 s …) and stays
  `connecting` meanwhile. Observed: connected 7–15 s after the lockfile appeared.
- A non-default install is only found through the process lookup (about every 30 s while
  disconnected) until the install-dir setting exists.

## Players, ranked and game data (verified 2026-12-02)

- Riot ID lookup: `/lol-summoner/v1/summoners?name=<gameName%23tagLine>` returns the full summoner
  record (`puuid`, `gameName`, `tagLine`, `summonerLevel`, `profileIconId`, …) and 404 for an
  unknown Riot ID. `/lol-summoner/v1/alias/lookup?gameName=&tagLine=` answers unknown names with
  empty strings instead of an error, so prefer the former.
- Another player by puuid: `/lol-summoner/v2/summoners/puuid/{puuid}` (same shape as the current
  summoner). Their rank: `/lol-ranked/v1/ranked-stats/{puuid}`, same shape as
  `/lol-ranked/v1/current-ranked-stats`.
  - For other players below Master, `losses` is reported as 0 (e.g. Gold 62/0, Diamond flex 42/0)
    while Master and above have real records (422/414). Wins look real. Show wins only when
    losses are 0; never compute a win rate from them.
- Game data lists (`/lol-game-data/assets/v1/…`): `champion-summary.json` (262; `id`, `name`,
  `alias` = English key, `squarePortraitPath`), `items.json` (`iconPath`), `summoner-spells.json`
  (`iconPath`), `perkstyles.json` (`styles`), `perks.json`, `queues.json`. Icons are served from
  the paths they list, e.g. `/lol-game-data/assets/v1/champion-icons/{id}.png`.
- Queues: `/lol-game-queues/v1/queues` (96) with `name`, `shortName`, `gameMode`.
- Names from the LCU are in the client's language (`/riotclient/region-locale` -> `locale`, e.g.
  `zh_CN`): queue, champion, item and spell names come back localised. `alias` stays English.

## ARAM: Mayhem, champ select and item sets (verified 2026-12-03, client 16.23)

- Mayhem is `gameMode: "KIWI"` (queues from `/lol-game-queues/v1/queues`): 2400 (matchmade, the
  one with augment stats), 3270 (custom games: augments are not recorded, all `playerAugment*`
  are 0), 2410 ranked and 2450/3280 "Classic" (`KIWI_JADE`), both `PlatformDisabled` on EUW.
- Champ select: `GET /lol-champ-select/v1/session` (has `queueId`, `myTeam`, `localPlayerCellId`,
  …) and `GET /lol-champ-select/v1/session/my-selection` (`championId`, `spell1Id`, `spell2Id`).
  Set summoner spells with `PATCH /lol-champ-select/v1/session/my-selection`
  `{ spell1Id, spell2Id }` (both optional). Phase from `/lol-gameflow/v1/gameflow-phase`
  (`ChampSelect`, `InProgress`, …). Seen in a live Mayhem champ select (queue 2400): the
  player's champion is `myTeam[cellId === localPlayerCellId].championId`, set as soon as it is
  assigned and changed by bench swaps; `benchEnabled: true` and `benchChampions: [{ championId }]`
  fill up during the phase; `timer.phase` goes `BAN_PICK` → `FINALIZATION`. A dodge sends the
  phase back to `Matchmaking` and a new session starts. Spells PATCH not yet tried live.
- Champ select events (seen live, custom Mayhem game): `/lol-champ-select/v1/session` sends
  `Create` when the champ select starts (the gameflow phase `ChampSelect` follows in the same
  second), `Update` as the session changes (`timer.phase` `BAN_PICK` → `FINALIZATION` →
  `GAME_STARTING`; the champion appeared with the `FINALIZATION` update, about 6 s in), and
  `Delete` at the end, after the gameflow phase has already moved to `GameStart` and
  `InProgress`. The `Delete` payload is a blank session (`queueId: 0`, empty `timer.phase`), not
  `null`, so treat the event type, not the payload, as the end. A custom Mayhem game's session has
  `queueId: 3270`. A bench swap is one `Update`: the player's `myTeam[].championId` becomes the
  bench champion's and `benchChampions` gets the old one (8 swaps in 30 s, all delivered in
  order). `trades` stayed empty (trades with teammates not tried).
- Live Client Data `GET https://127.0.0.1:2999/liveclientdata/playerlist` (verified 2026-12-03,
  matchmade Mayhem): answers a few seconds into loading, then lists all ten players with
  `riotId` (`name#tag`), `riotIdGameName`, `riotIdTagLine`, `summonerName`, `championName` (in the
  game's language; **not unique**: two champions can share one), `rawChampionName`
  (`game_character_displayname_<English key>`, matches the client's champion `alias` for all ten),
  `team` (`ORDER` or `CHAOS`), `isBot`, items, runes, spells and level. Every player was named
  (nobody in the game used streamer mode, so how a hidden player shows is not seen: the app
  accepts only a Riot ID with a tag that is not just the champion's name). The order changes with
  the scoreboard; names and teams stay. The in-game session (`gameData.teamOne/Two`) has ids but no
  names, so it is not used to name anyone.
- Live Client Data API (`https://127.0.0.1:2999/liveclientdata/allgamedata`, Riot's in-game API,
  self-signed TLS): 404 for the first seconds of loading, then `{ activePlayer, allPlayers, events,
gameData }`. `gameData.gameMode` is `"KIWI"` in Mayhem. It has no augment data at all (no fields
  or events); `activePlayer.fullRunes` is `{}` and `allPlayers[].runes` is null. Players have
  `rawChampionName` (`game_character_displayname_Zilean`), items, summoner spells and level.
- Summoner spells per mode (`/lol-game-data/assets/v1/summoner-spells.json`, each has
  `gameModes`): ARAM: Mayhem (`KIWI`) allows Cleanse (1), Flash (4), Ghost (6), Heal (7), Clarity
  (13), Ignite (14), Barrier (21) and Mark (32). **Exhaust (3) is normal ARAM only.** OP.GG's
  build data is normal ARAM, so its spell recommendations can include Exhaust: filter by
  `KIWI`. Each spell also has a `summonerLevel` to unlock it (Barrier 4, Clarity 6, Flash 7,
  Mark 6, Cleanse 9, Ignite 9), so a low-level account can be refused a spell.
- Spell slots: `spell1Id` is the first key (D), `spell2Id` the second (F). OP.GG lists a pair in
  id order (`[4, 6]`), with no key order, so the app puts Flash on the key chosen in Settings (D,
  F, or by default the key the player already has it on, F if they do not: the recorded session
  had Mark on D, Flash on F). `GET
/lol-champ-select/v1/session/my-selection` gives the current pair. The `PATCH` to the same URL
  with `{ spell1Id, spell2Id }` works (seen live, custom Mayhem game): the spells changed within
  about a second of the champion being assigned or swapped, with Flash staying on F each time.
- Item sets: `GET /lol-item-sets/v1/item-sets/{summonerId}/sets` →
  `{ accountId, timestamp, itemSets: [{ uid, title, mode, map, type, sortrank, startedFrom,
associatedChampions, associatedMaps, blocks: [{ type, items: [{ id, count }],
showIfSummonerSpell, hideIfSummonerSpell }], preferredItemSlots }] }`. `PUT` the same shape to
  replace the whole list, so an import must read the list, swap only its own set and write back
  the player's other sets unchanged. Item ids are strings. `associatedMaps: [12]` is Howling
  Abyss. Verified live: a `PUT` with the player's own sets unchanged plus one new set worked and
  the existing sets came back identical; the client keeps the `uid` it is given.
  On disk (looked at once, read-only; the app never touches these): the client mirrors the list into
  `<install dir>\Config\ItemSets.json` (same `{ accountId, itemSets }` shape; its `timestamp` is
  stale) and writes one file per champion set at
  `<install dir>\Config\Champions\<champion alias>\Recommended\RIOT_ItemSet_<n>.json`. An
  imported "League Tool - ..." set appeared in both within a second of the `PUT`.
- Chat note (2026-12-04, custom game with bots): `GET /lol-chat/v1/conversations` lists the rooms;
  the champion select one has `type: 'championSelect'` (id `...@lol-champ-select.eu1.pvp.net`, it
  stays in the list after the champion select). `POST /lol-chat/v1/conversations/{id}/messages`
  with `{ body, type }` is accepted for any `type` and stored: the message then has an empty
  `fromId` (no sender, so not a message of the player's), next to the room's own `joined_room`
  system message. It was not seen in the client's chat window, as `celebration` or as `system`:
  the owner saw "Connecting..." in that chat, so the room had probably not connected (the chat
  session itself was `loaded`, availability `chat`). In a real queue's champion select, where the
  room connects, the `celebration` line showed in the chat (the owner's check, 2026-12-04), and it
  is seen only by the player, not by other players.

## Champ select players (verified 2026-12-03, custom Summoner's Rift with bots, queue 3100)

- `myTeam[]` and `theirTeam[]` entries have `cellId`, `team` (1 or 2), `championId` (0 = none yet),
  `assignedPosition`, `puuid`, `gameName`, `tagLine`, `summonerId`, `obfuscatedPuuid`,
  `obfuscatedSummonerId`, `isHumanoid` and `nameVisibilityType`.
- The local player: `nameVisibilityType: "VISIBLE"` with `puuid`, `gameName`, `tagLine` and
  `summonerId` set. Bots on the player's team: `VISIBLE` with a `puuid` (a GUID) but no `gameName`,
  `tagLine` or `summonerId`. The other team: `"HIDDEN"`, empty `puuid` and names, `championId: 0`
  until the game starts. (`isHumanoid` was false for the player and true for the bots.)
- The app looks up only entries that are `VISIBLE` with a `puuid`, `gameName` and `tagLine`; the
  obfuscated ids are never used. Matchmade Mayhem (queue 2400, 2026-12-03): the five players on the
  player's team were all `VISIBLE` with `puuid`, `gameName` and `tagLine` from the first session
  event; the other five were `HIDDEN` with nothing. After a dodge and requeue the player's team had
  `cellId`s 5 to 9 (team 2), so `myTeam` is not always cells 0 to 4.

## Gameflow session during a game (verified 2026-12-03, matchmade Mayhem, queue 2400)

- `GET /lol-gameflow/v1/session` in `InProgress` (also `Reconnect`, `PreEndOfGame`, `EndOfGame`)
  has `gameData.teamOne[]` and `teamTwo[]`, five each, `gameData.queue.id`, `gameData.gameId`,
  `gameData.playerChampionSelections[]` (champion, skin, spells by puuid).
- An entry: `championId`, `puuid`, `summonerId`, `profileIconId`, `selectedPosition` / `selectedRole`
  (`NONE...`), `teamParticipantId`, `teamOwner`, `lastSelectedSkinIndex`, `summonerName` and
  `summonerInternalName` (**both empty for everyone**). Which team is yours: the one holding your
  puuid (the order is by the game's team, not yours).
- So the client gives champions and ids for both teams but no names in a running game, and the
  champion select already kept the other team's ids hidden. The app uses only the champions from
  it, and uses the ids of the other team for nothing (no lookups); the names come from the
  finished game's block.

## Rune pages (verified 2026-12-04)

- `GET /lol-perks/v1/pages` lists the pages (`id`, `name`, `isEditable`, `isActive`, `current`,
  `order`, `primaryStyleId`, `subStyleId`, `selectedPerkIds` (9), `isValid`).
  `GET /lol-perks/v1/inventory` has `ownedPageCount`, `customPageCount` and `canAddCustomPage`
  (false when every slot is used, as on the owner's account: 4 of 4).
- `PUT /lol-perks/v1/pages/{id}` with `{ name, primaryStyleId, subStyleId, selectedPerkIds, current }`
  rewrites a page (201); `current: true` makes it the one in use. Tried live with OP.GG's most played
  Ashe ADC page: it read back valid with the nine ids, then the page was put back as it was.
  `POST /lol-perks/v1/pages` adds a page (not tried: there was no free slot). Names are cut to about
  25 characters.
- The app writes `League Tool - <champion>` in its own page, the first time in the last page by
  `order` when there is no room, which the owner allowed.

## Ready check (the endpoints exist; the accept was not tried live)

- The gameflow phase is `ReadyCheck` while "Match found" is up. `GET /lol-matchmaking/v1/ready-check`
  gives `{ state, playerResponse, dodgeWarning, timer, declinerIds }` (`InProgress` and `None` while
  the player has not answered) and answers 404 "Not attached to a matchmaking queue" outside one.
  `POST /lol-matchmaking/v1/ready-check/accept` (and `/decline`) answers it. The auto accept setting
  uses only the accept, only for an open check the player has not answered.
- The client also has an accept of its own: `GET /lol-lobby-team-builder/v1/ready-check/is-auto-accept`.
- Riot's developer policy asks League client tools to be registered with it before release and
  limits them to its approved endpoints; nothing found names auto accept. Fine for this personal
  tool; register the app first if it is ever released.

## End of game (verified 2026-12-03, custom ARAM: Mayhem game, client 16.23)

- `GET /lol-end-of-game/v1/eog-stats-block` answers 404 until the gameflow phase is `EndOfGame`
  (seen at the `InProgress` -> `EndOfGame` change; `PreEndOfGame` and `WaitingForStats` were not
  seen in a custom game), then 200 with about 17 kB: `gameId`, `gameLength` (seconds),
  `gameMode` (`KIWI`), `queueType`, `gameType` (`CUSTOM_GAME`), `endOfGameTimestamp` (ms),
  `teams: [{ teamId, isWinningTeam, isPlayerTeam, players: [...], stats }]`, `localPlayer` (the
  same shape as a team player, plus `isLocalPlayer: true` on the copy inside the team) and
  progression fields (`experienceEarned`, `ipEarned` are 0 in a custom game).
- A player: `puuid`, `riotIdGameName`, `riotIdTagLine`, `championId`, `championName`, `level`,
  `items` (7 slots, 0 = empty; the last is the role-bound item, 220013 on ARAM: Mayhem), `spell1Id`,
  `spell2Id`, `teamId`, `leaver`, `wasAfk`, and `stats`.
- `stats` has about 190 keys, every number twice: `UPPER_SNAKE` (older names) and `camelCase`
  (`kills`, `deaths`, `assists`, `totalMinionsKilled`, `neutralMinionsKilled`, `goldEarned`,
  `totalDamageDealtToChampions`, `totalDamageTaken`, `totalHeal`, `visionScore`, `champLevel`,
  `largestMultiKill`, `playerAugment1` .. `playerAugment6` ...). Read the camelCase ones. The
  augments are the client's Mayhem augment ids (0 = none); `PLAYER_AUGMENT_n` repeats them.
- The raw JSON has duplicate keys that differ only in case (`ASSISTS` / `assists`), which breaks
  PowerShell's `ConvertFrom-Json`; `JSON.parse` is fine.
- Timeline for the charts: `GET /lol-match-history/v1/game-timelines/{gameId}` answers 200 at the
  end of the game with `frames` every 60 s plus one at the end (`timestamp` in ms; 10 frames for
  an 8:17 game). A frame has `participantFrames: { "<participantId>": { totalGold, xp, level,
minionsKilled, jungleMinionsKilled, currentGold, position } }` and `events` (`CHAMPION_KILL` with
  `killerId` (0 = not a champion), `victimId`, `assistingParticipantIds`; `BUILDING_KILL`, ...).
  There is no damage per minute. `GET /lol-match-history/v1/games/{gameId}` gives
  `participants[].teamId` and `participantIdentities[].player.puuid`, to tell which participant is
  you and who is on which team. Only a solo custom game (one participant) was seen.
- Phases at the end of a real matchmade game (2026-12-03, after a `Reconnect`): `WaitingForStats`,
  `PreEndOfGame`, then `EndOfGame`; the block answered 404 during the first two. Verified against a
  real 10-player, 20 minute Mayhem game: the timeline's last frame matched the game record exactly
  (gold, kills, deaths, assists), and your team's kills equalled the enemy team's deaths.
- The client can stay in `PreEndOfGame` and never reach `EndOfGame` (seen 2026-12-03). The game's
  record is then the only source: `GET /lol-match-history/v1/games/{gameId}` has `gameDuration`,
  `gameCreation`, `queueId`, `gameMode`, `teams[].win` (`"Win"` / `"Fail"`) and per player
  `participants[].stats` with `kills`, `deaths`, `assists`, `champLevel`, `totalMinionsKilled`,
  `neutralMinionsKilled`, `goldEarned`, `totalDamageDealtToChampions`, `totalDamageTaken`,
  `totalHeal`, `visionScore`, `turretKills` (the end-of-game block says `turretTakedowns`),
  `largestMultiKill`, `item0` to `item6`, `playerAugment1` to `playerAugment6` and `win` (boolean);
  `spell1Id`, `spell2Id`, `championId` and `teamId` are on the participant. The `gameId` is in
  `/lol-gameflow/v1/session` (`gameData.gameId`) during the game and the phases after it, and the
  newest entry of `/lol-match-history/v1/products/lol/current-summoner/matches` is the last game.
  Checked against the real stuck game: kills, deaths, assists, gold, items and augments match.
- Not seen: what a matchmade game adds (XP, IP, mastery), a remake, an early surrender.
  , client 16.23)

From the client's own API description (`POST /help`) and live calls:

- `GET /lol-replays/v1/configuration`: `isReplaysEnabled`, `isReplaysForMatchHistoryEnabled`,
  `isPlayingGame`, `isPlayingReplay`, `isPatching`, `gameVersion`, …
- `GET /lol-replays/v1/metadata/{gameId}` -> `{ gameId, state, downloadProgress }`. `state` is one
  of `checking`, `found`, `watch`, `download`, `downloading`, `incompatible`, `missingOrExpired`,
  `retryDownload`, `lost`, `error`, `maxLimitReached`, `unsupported`. `downloadProgress` holds
  leftover garbage (e.g. 2113232725) unless the state is `downloading`.
- A game the client has not shown in its own match history (another player's game, an old game)
  answers 404 "Plugin found no local metadata. Try using the POST metadata create endpoint first".
  `POST /lol-replays/v2/metadata/{gameId}/create` with `{ gameVersion, gameType, queueId, gameEnd }`
  (from the match data: `gameVersion`, `gameType`, `queueId`, `gameEndTimestamp`) registers it;
  the next GET answers at once (`download` for current-patch games, `incompatible` for older
  patches). Works for games the player was not in.
- `POST /lol-replays/v1/rofls/{gameId}/download` and `.../watch`, body
  `{ componentType: string }` (any label). Download of an ARAM replay took about 2 s; progress
  arrives as websocket events on `/lol-replays/v1/metadata/{gameId}` (`downloading`, then
  `watch`). Watch starts the game client in replay mode (not exercised in checks).
- `GET /lol-replays/v1/rofls/path` -> the replay folder, e.g.
  `C:/Users/<user>/Documents/League of Legends/Replays`. Files are named
  `<platformId>-<gameId>.rofl` (e.g. `EUW1-8062826906.rofl`).
- Deleting a `.rofl` file is not noticed: the metadata stays `watch`, and `download` answers 204
  but does nothing. `POST /lol-replays/v1/rofls/scan` (204) and re-running the v2 create do not
  refresh it either. A `watch` request for the missing file starts nothing and resets the state to
  `download` (verified 2026-12-02), after which `download` works again.

## Honor and play again (checked 2026-12-04, outside a game: names and shapes only)

- `GET /lol-honor-v2/v1/ballot`: `{ eligibleAllies[], eligibleOpponents[], gameId, honoredPlayers[],
votePool: { votes, ... } }`; empty (`gameId` 0) when there is no vote. An eligible player has
  `puuid`, `summonerId`, `summonerName`, `championName`, `championId`, `role`, `botPlayer`.
  `GET /lol-honor-v2/v1/config` has `SecondsToVote: 40`.
- `POST /lol-honor/v1/honor` (the owner's pointer) takes `{ recipientPuuid, honorType }`; the
  ballot's `honoredPlayers` have the same shape, and the config has `ceremonyV3Enabled: true`, so
  this is the vote the app sends. The older `POST /lol-honor-v2/v1/honor-player` takes
  `{ summonerId, puuid, honorType, gameId }`. `POST /lol-honor/v1/ballot` exists (no body, answers
  a string; `GET` is 405) and is not used. The `honorType` values (`COOL`, `SHOTCALLER`, `HEART`) and the phase in
  which the ballot fills are NOT verified against a real vote yet; the app polls the ballot in
  `WaitingForStats`, `PreEndOfGame` and `EndOfGame`.
- `POST /lol-lobby/v2/play-again` (no body) is the "Play again" button; `.../play-again-decline`
  exists too. Not verified against a real game yet.
- First real game (2026-12-04, watcher log): `WaitingForStats` and `PreEndOfGame` came at the same
  moment; the ballot filled within 0.2 s of `PreEndOfGame` with `votePool.votes: 2` and the four
  teammates (names in the client's language). `POST /lol-honor/v1/honor` with `HEART` worked: the
  ballot's `honoredPlayers` then held one `{ honorType: 'HEART', ... }` and `votes` stayed 2 (so
  the votes left are `votes` minus `honoredPlayers`). The client then went `PreEndOfGame` -> `Lobby`
  42 s later with no `EndOfGame` (the player's own click). After the game `votes` went back to 1.

## Rewards (checked 2026-12-04, claims run from the app)

- `GET /lol-rewards/v1/grants`: `{ info, rewardGroup }[]`. `info`: `id`, `rewardGroupId`, `status`
  (`PENDING_SELECTION` waits for a pick; `FULFILLED` is done and stays in the list), `dateCreated`,
  `selectedIds`, `grantorDescription.appName` (`cap.progression` for level rewards). `rewardGroup`:
  `rewards[]` (`id`, `quantity`, `localizations.title`, `media.iconUrl`), `selectionStrategyConfig`
  (`minSelectionsAllowed`, `maxSelectionsAllowed`); its `localizations.title` is a placeholder
  ("Placeholder Name for Reward Group DO NOT TRANSLATE"), so the app names a grant after its
  rewards. Claim: `POST /lol-rewards/v1/grants/{id}/select` with `{ grantId, rewardGroupId,
selections: [rewardId] }` (the client's help gives these three fields; a bulk call,
  `POST /lol-rewards/v1/select-bulk`, exists).
- `GET /lol-event-hub/v1/events`: `eventInfo.unclaimedRewardCount`, `eventName`.
  `.../events/{id}/reward-track/unclaimed-rewards` answers `{ rewardsCount }`. What is waiting is
  listed in `reward-track/items` and `reward-track/bonus-items`: each item has `rewardOptions[]`
  with a `state`, and the options in the `Unselected` state are the unclaimed ones (3 x 750 Blue
  Essence, in the bonus items; `rewardName`, `thumbIconPath`). `Selected` is already claimed and
  `Locked` not reached. The item's own `state` is `Locked` throughout, so it says nothing. Claim:
  `POST .../events/{id}/reward-track/claim-all` (no body).
- The grants and the event's unclaimed rewards overlap: with 4 of each, the owner claimed one
  grant in another tool and both counts dropped by one.
- `GET /lol-missions/v1/missions`: 166 on the owner's account (`COMPLETED`, `PENDING`, `DUMMY`),
  none in `SELECT_REWARDS`, so the claim shape is unverified: a mission has `rewards[]` with
  `rewardGroup` (a string such as `'0'`) and `rewardGroupSelected`; claim is
  `PUT /lol-missions/v1/player/{missionId}` with `{ rewardGroups: [groupId] }` (the client's
  help). How many groups may be taken (`selectMaxGroupCount`) was not seen on a mission.
- Reward icons are `/lol-game-data/assets/...` paths; the app fetches them with the client's
  credentials and hands the page data URLs (only paths under that prefix).
- Claims seen working (owner's account, 2026-12-04): the grants `select` call with
  `{ grantId, rewardGroupId, selections: [rewardId] }` marks the grant `FULFILLED` and drops the
  event's `unclaimedRewardCount` and `rewardsCount` by one, its bonus option `Unselected` ->
  `Selected`. The answer comes before the lists change: the grant was still `PENDING_SELECTION`
  about 0.2 s after the call returned and the event count lagged by about a second more, so the app
  waits for the lists after a claim. Claiming the last grants took the event to 0, and the event's
  own `claim-all` was then not needed (the app reports "nothing left"). Missions were not tried.

## Starting the queue (names checked 2026-12-04 with the client up and no lobby; the call itself not run)

- `POST /lol-lobby/v2/lobby/matchmaking/search` (no body) is the lobby's "Find match" call;
  `DELETE` on the same path cancels. `GET /lol-lobby/v2/lobby/matchmaking/search-state` answers
  `{ searchState, errors[], lowPriorityData: { penaltyTime, penaltyTimeRemaining, reason, ... } }`
  (`searchState: "Invalid"` with no search).
- `GET /lol-lobby/v2/lobby` is 404 `LOBBY_NOT_FOUND` outside a lobby. In one it has
  `canStartActivity` (the client's own "the queue can start": a queue chosen, no restriction),
  `restrictions[]`, `warnings[]`, `gameConfig`, and `localMember` with `isLeader` and
  `allowedStartActivity`. The app starts only when `canStartActivity` is true and the local member
  may start, in the lobby that follows `WaitingForStats`/`PreEndOfGame`/`EndOfGame`, once per
  lobby (the owner chose no limit on games in a row).

## Bench swap (seen working 2026-12-05, custom ARAM: Mayhem games)

- `POST /lol-champ-select/v1/session/bench/swap/{championId}` (no body; `championId` is an int) is
  the client's own bench click. The session's `benchChampions: [{ championId }]` is the bench and
  `benchEnabled` says the mode has one. The app swaps only on the player's click, and only for a
  champion that is on the bench in its own copy of the session. Swaps with teammates
  (`.../champion-swaps/{id}/request`) exist too and are not used.
- Seen with a watcher (2026-12-05): a swap changes the player's `myTeam[].championId` and swaps it
  with the bench entry in one session update. The bench entries are only `{ championId,
isPriority }` (`isPriority` was never set) and the session has no cooldown field. The client's
  own swaps were 3.1 to 3.6 s apart (its cooldown); swaps from the app were accepted 0.16 to
  0.4 s apart with no refusal in a custom game, so the cooldown is the client's screen, not its
  server. The owner decided the panel does not imitate the cooldown. Whether a matchmade queue's
  server refuses faster swaps was not seen.

## Choosing at the start (seen with a watcher 2026-12-05, custom ARAM: Mayhem; the pick call worked in the owner's next game)

- The start of an ARAM or ARAM: Mayhem champion select (`timer.phase` `BAN_PICK`, about 15 s) shows
  the player 2 or 3 champions to choose from. The session does not list them: `benchChampions`
  is empty, the player's `championId` is 0 and their pick action is `{ actorCellId, type: "pick",
isInProgress: true, completed: false, championId: 0 }` with `allowSubsetChampionPicks: true`.
  They come from `GET /lol-lobby-team-builder/champ-select/v1/subset-champion-list` (a list of
  champion ids: `[910, 887]` and `[901, 161, 3]` in two games), which answers 404 ("no available
  pickable subset champion data") once the player has chosen. `pickable-champion-ids` is the whole
  pool (173), not the offer.
- After the player chooses (the pick action `completed: true`, `championId` the choice), the
  `FINALIZATION` update has the offered champions the player did not choose in `benchChampions`
  (choosing 161 from `[901, 161, 3]` left `[3, 901]`).
- The client's own call to choose is `PATCH /lol-champ-select/v1/session/actions/{id}` with an
  action `{ championId, completed }` (the client's help; a `POST .../actions/{id}/complete` exists
  too). The app sends `{ championId, completed: true }` on the player's own in-progress pick
  action. The owner reported it worked as expected in a game (2026-12-05, not recorded).
