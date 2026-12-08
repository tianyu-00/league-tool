/**
 * Match data as it arrives over IPC (normalised in main, see src/main/sgp/types.js).
 *
 * @typedef {Object} Participant
 * @property {string} puuid
 * @property {string} gameName
 * @property {string} tagLine
 * @property {number} championId
 * @property {number} champLevel
 * @property {number} teamId
 * @property {boolean} win
 * @property {number} kills
 * @property {number} deaths
 * @property {number} assists
 * @property {number} cs
 * @property {number} gold
 * @property {number} damageToChampions
 * @property {number} visionScore
 * @property {number} largestMultiKill
 * @property {number | null} subteamId
 * @property {string | null} position
 * @property {(number | null)[]} items
 * @property {(number | null)[]} spells
 * @property {number[]} augments
 * @property {{ primaryStyle: number, keystone: number | null, subStyle: number | null } | null} runes
 * @property {import('../../../main/sgp/types.js').SgpParticipantStats} stats  Detailed stats.
 * @property {import('../../../main/sgp/types.js').SgpExtraStats} [extra]  Every other stat the
 *   client gave (the post-game page only).
 *
 * @typedef {Object} Game
 * @property {string} matchId
 * @property {number} gameId
 * @property {number} queueId
 * @property {string} gameVersion
 * @property {string} gameType
 * @property {number} endedAt
 * @property {number} startedAt
 * @property {number} durationSec
 * @property {{ teamId: number, win: boolean, objectives: Record<string, number> }[]} teams
 * @property {Participant[]} participants
 */

export {}
