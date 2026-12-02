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
 * One game in a match history page. Minimal for now; M4 adds participants and teams.
 *
 * @typedef {Object} SgpMatchSummary
 * @property {string} matchId  e.g. `EUW1_7123456789`.
 * @property {number} gameId
 * @property {number} queueId
 * @property {number} startedAt  ms since epoch (`gameCreation`).
 * @property {number} durationSec
 */

/**
 * @typedef {Object} SgpMatchHistoryPage
 * @property {SgpMatchSummary[]} games  Newest first.
 */

export {}
