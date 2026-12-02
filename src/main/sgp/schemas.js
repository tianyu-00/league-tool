// zod schemas for SGP responses (one per endpoint) and their normalisers. Parse at the
// boundary and return a normalised shape, so an upstream change breaks one file.
// Field names verified against a live client, see docs/sgp.md.
import { z } from 'zod'

/** @typedef {import('./types.js').SgpSummoner} SgpSummoner */
/** @typedef {import('./types.js').SgpMatchHistoryPage} SgpMatchHistoryPage */

// match-history-query SUMMARY: { games: [{ metadata, json }] }. Only the fields M3 needs.
const matchSchema = z.object({
  metadata: z.object({ match_id: z.string().min(1) }),
  json: z.object({
    gameId: z.number().int(),
    queueId: z.number().int(),
    gameCreation: z.number(),
    gameDuration: z.number().nonnegative(),
  }),
})

export const matchHistorySchema = z.object({ games: z.array(matchSchema) }).transform(
  (raw) =>
    /** @type {SgpMatchHistoryPage} */ ({
      games: raw.games.map(({ metadata, json }) => ({
        matchId: metadata.match_id,
        gameId: json.gameId,
        queueId: json.queueId,
        startedAt: json.gameCreation,
        durationSec: json.gameDuration,
      })),
    }),
)

// Unknown keys are stripped by z.object, so only what is listed here can leave this module.
export const summonerSchema = z
  .object({
    puuid: z.string().min(1),
    level: z.number().int().nonnegative(),
    profileIconId: z.number().int(),
    privacy: z.string().optional(),
    lastGameDate: z.number().optional(),
  })
  .transform(
    (raw) =>
      /** @type {SgpSummoner} */ ({
        puuid: raw.puuid,
        level: raw.level,
        profileIconId: raw.profileIconId,
        privacy: raw.privacy ?? null,
        lastGameAt: raw.lastGameDate && raw.lastGameDate > 0 ? raw.lastGameDate : null,
      }),
  )
