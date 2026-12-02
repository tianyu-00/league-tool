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

export {}
