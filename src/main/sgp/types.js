/**
 * SGP data shapes. SGP is undocumented and may change without notice:
 * every shape here must have a matching zod schema in ./schemas.js and be
 * validated at the module boundary. Nothing outside src/main/sgp should see
 * raw SGP responses.
 */

/**
 * A player's summoner record (summoner-ledge, league_edge host).
 *
 * @typedef {Object} SgpSummoner
 * @property {string} puuid
 * @property {number} level
 * @property {number} profileIconId
 * @property {string | null} privacy  e.g. `PUBLIC`; null if missing.
 * @property {number | null} lastGameAt  ms since epoch; null if unknown.
 */

/**
 * Runes a player took. Null on the participant when the mode has none (all ids are 0).
 *
 * @typedef {Object} SgpRunes
 * @property {number} primaryStyle  e.g. 8000 (Precision).
 * @property {number | null} keystone  First primary selection, e.g. 8010.
 * @property {number | null} subStyle
 */

/**
 * One player in a game.
 *
 * @typedef {Object} SgpParticipant
 * @property {string} puuid
 * @property {string} gameName  Riot ID name; '' if missing.
 * @property {string} tagLine  Riot ID tag; '' if missing.
 * @property {number} championId
 * @property {string} championName  Riot's internal English key, e.g. `MonkeyKing`.
 * @property {number} champLevel
 * @property {number} teamId  100 or 200.
 * @property {number | null} subteamId  Arena team; null outside Arena.
 * @property {boolean} win
 * @property {number} kills
 * @property {number} deaths
 * @property {number} assists
 * @property {number} cs  Minions plus neutral monsters.
 * @property {number} gold
 * @property {number} damageToChampions
 * @property {number} visionScore
 * @property {number} largestMultiKill  1 = single kill, 2 = double … 5 = penta; 0 without kills.
 * @property {(number | null)[]} items  7 slots (item0–item6); null for an empty slot.
 * @property {(number | null)[]} spells  2 summoner spell ids; null if missing.
 * @property {number[]} augments  Augment ids in modes that have them (Hextech ARAM, Arena);
 *   empty otherwise.
 * @property {SgpRunes | null} runes
 * @property {string | null} position  `TOP`, `JUNGLE`, `MIDDLE`, `BOTTOM`, `UTILITY`; null outside
 *   Summoner's Rift.
 * @property {SgpParticipantStats} stats  Detailed stats for the game detail.
 */

/**
 * Detailed per-player stats. Missing numbers are 0 and missing flags false.
 *
 * @typedef {Object} SgpParticipantStats
 * @property {boolean} firstBloodKill
 * @property {boolean} firstBloodAssist
 * @property {number} doubleKills
 * @property {number} tripleKills
 * @property {number} quadraKills
 * @property {number} pentaKills
 * @property {number} killingSprees
 * @property {number} largestKillingSpree
 * @property {number} longestTimeAliveSec
 * @property {number} timeDeadSec
 * @property {number} largestCrit
 * @property {number} physicalToChampions
 * @property {number} magicToChampions
 * @property {number} trueToChampions
 * @property {number} damageDealt  To everything (champions, minions, monsters, structures).
 * @property {number} damageTaken
 * @property {number} damageMitigated  Self-mitigated damage.
 * @property {number} healing  Total healing done (self and others).
 * @property {number} healingOnTeammates
 * @property {number} shieldingOnTeammates
 * @property {number} ccTimeSec  Time crowd-controlling others (`timeCCingOthers`).
 * @property {number} damageToBuildings
 * @property {number} damageToObjectives
 * @property {number} wardsPlaced
 * @property {number} wardsKilled
 * @property {number} controlWardsBought
 * @property {number} goldSpent
 * @property {number} turretTakedowns
 * @property {number} inhibitorTakedowns
 * @property {number} objectivesStolen
 */

/** Every other stat the client gave, by its field name (numbers and flags). @typedef {Record<string, number | boolean>} SgpExtraStats */

/**
 * @typedef {Object} SgpTeam
 * @property {number} teamId
 * @property {boolean} win
 * @property {number[]} bans  Champion ids; empty without bans.
 * @property {Record<string, number>} objectives  Kills per objective, e.g. `{ tower: 9 }`.
 */

/**
 * One game in a match history page.
 *
 * @typedef {Object} SgpMatch
 * @property {string} matchId  e.g. `EUW1_7123456789`.
 * @property {number} gameId
 * @property {number} queueId
 * @property {string} gameMode  e.g. `CLASSIC`, `ARAM`, `KIWI`.
 * @property {number} mapId
 * @property {number} startedAt  ms since epoch (`gameCreation`).
 * @property {number} durationSec
 * @property {number} endedAt  ms since epoch (`gameEndTimestamp`, or start + duration).
 * @property {string} gameVersion  e.g. `16.23.841.8428`; '' if missing. Needed for replays.
 * @property {string} gameType  e.g. `MATCHED_GAME`; '' if missing. Needed for replays.
 * @property {SgpTeam[]} teams
 * @property {SgpParticipant[]} participants
 */

/**
 * @typedef {Object} SgpMatchHistoryPage
 * @property {SgpMatch[]} games  Newest first.
 */

export {}
