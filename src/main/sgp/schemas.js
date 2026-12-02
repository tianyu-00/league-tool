// zod schemas for SGP responses (one per endpoint) and their normalisers. Parse at the
// boundary and return a normalised shape, so an upstream change breaks one file.
// Field names verified against a live client, see docs/sgp.md.
import { z } from 'zod'

/** @typedef {import('./types.js').SgpSummoner} SgpSummoner */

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
