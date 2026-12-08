// zod schemas for SGP responses (one per endpoint) and their normalisers. Parse at the
// boundary and return a normalised shape, so an upstream change breaks one file.
// Field names verified against a live client, see docs/sgp.md.
import { z } from 'zod'

/** @typedef {import('./types.js').SgpSummoner} SgpSummoner */
/** @typedef {import('./types.js').SgpMatchHistoryPage} SgpMatchHistoryPage */
/** @typedef {import('./types.js').SgpParticipant} SgpParticipant */
/** @typedef {import('./types.js').SgpRunes} SgpRunes */

// Lenient field types: a stat Riot leaves out or changes type becomes 0 / '' / false instead of
// failing the whole page. Only identifiers and times are required.
const num = z.number().catch(0)
const str = z.string().catch('')
const bool = z.boolean().catch(false)
const id = (value) => (Number.isInteger(value) && value > 0 ? value : null)

const perksSchema = z
  .object({
    styles: z
      .array(
        z.object({
          description: str,
          style: num,
          selections: z.array(z.object({ perk: num })).catch([]),
        }),
      )
      .catch([]),
  })
  .catch({ styles: [] })

/**
 * @param {z.infer<typeof perksSchema>} perks
 * @returns {SgpRunes | null}
 */
function normaliseRunes(perks) {
  const primary = perks.styles.find((s) => s.description === 'primaryStyle')
  const sub = perks.styles.find((s) => s.description === 'subStyle')
  if (!primary || !id(primary.style)) return null // modes without runes report zeros
  return {
    primaryStyle: primary.style,
    keystone: id(primary.selections[0]?.perk),
    subStyle: id(sub?.style),
  }
}

/**
 * Detailed per-player stats: normalised name -> raw participant field. Numbers default to 0 and
 * flags to false when missing, so a field Riot drops shows as 0 instead of failing the game.
 */
const STAT_NUMBERS = {
  doubleKills: 'doubleKills',
  tripleKills: 'tripleKills',
  quadraKills: 'quadraKills',
  pentaKills: 'pentaKills',
  killingSprees: 'killingSprees',
  largestKillingSpree: 'largestKillingSpree',
  longestTimeAliveSec: 'longestTimeSpentLiving',
  timeDeadSec: 'totalTimeSpentDead',
  largestCrit: 'largestCriticalStrike',
  physicalToChampions: 'physicalDamageDealtToChampions',
  magicToChampions: 'magicDamageDealtToChampions',
  trueToChampions: 'trueDamageDealtToChampions',
  damageDealt: 'totalDamageDealt',
  damageTaken: 'totalDamageTaken',
  damageMitigated: 'damageSelfMitigated',
  healing: 'totalHeal',
  healingOnTeammates: 'totalHealsOnTeammates',
  shieldingOnTeammates: 'totalDamageShieldedOnTeammates',
  ccTimeSec: 'timeCCingOthers',
  damageToBuildings: 'damageDealtToBuildings',
  damageToObjectives: 'damageDealtToObjectives',
  wardsPlaced: 'wardsPlaced',
  wardsKilled: 'wardsKilled',
  controlWardsBought: 'visionWardsBoughtInGame',
  goldSpent: 'goldSpent',
  turretTakedowns: 'turretTakedowns',
  inhibitorTakedowns: 'inhibitorTakedowns',
  objectivesStolen: 'objectivesStolen',
}
const STAT_FLAGS = {
  firstBloodKill: 'firstBloodKill',
  firstBloodAssist: 'firstBloodAssist',
}

const statFields = {
  ...Object.fromEntries(Object.values(STAT_NUMBERS).map((raw) => [raw, num])),
  ...Object.fromEntries(Object.values(STAT_FLAGS).map((raw) => [raw, bool])),
}

/** @param {Record<string, any>} p */
function normaliseStats(p) {
  return /** @type {import('./types.js').SgpParticipantStats} */ ({
    ...Object.fromEntries(Object.entries(STAT_NUMBERS).map(([key, raw]) => [key, p[raw]])),
    ...Object.fromEntries(Object.entries(STAT_FLAGS).map(([key, raw]) => [key, p[raw]])),
  })
}

/** The raw field names the detailed stats already cover. */
export const COVERED_STAT_FIELDS = new Set([
  ...Object.values(STAT_NUMBERS),
  ...Object.values(STAT_FLAGS),
])

const detailedStatsSchema = z.object(statFields)

/**
 * The detailed stats from any object that carries the League field names (the end-of-game block's
 * stats, a match history record's): missing or odd values are 0 / false.
 *
 * @param {unknown} raw
 */
export function parseDetailedStats(raw) {
  const parsed = detailedStatsSchema.safeParse(raw && typeof raw === 'object' ? raw : {})
  return normaliseStats(parsed.success ? parsed.data : {})
}

const participantSchema = z
  .object({
    ...statFields,
    // Lenient too: bots in co-op games may not carry a real puuid.
    puuid: str,
    riotIdGameName: str,
    riotIdTagline: str,
    championId: num,
    championName: str,
    champLevel: num,
    teamId: num,
    playerSubteamId: num,
    win: bool,
    kills: num,
    deaths: num,
    assists: num,
    totalMinionsKilled: num,
    neutralMinionsKilled: num,
    goldEarned: num,
    totalDamageDealtToChampions: num,
    visionScore: num,
    largestMultiKill: num,
    item0: num,
    item1: num,
    item2: num,
    item3: num,
    item4: num,
    item5: num,
    item6: num,
    // Summoner's Rift games use summoner1Id/2Id; some modes (e.g. Hextech ARAM, queue 2400) only
    // report spell1Id/2Id.
    summoner1Id: num,
    summoner2Id: num,
    spell1Id: num,
    spell2Id: num,
    playerAugment1: num,
    playerAugment2: num,
    playerAugment3: num,
    playerAugment4: num,
    playerAugment5: num,
    playerAugment6: num,
    perks: perksSchema,
    teamPosition: str,
  })
  .transform(
    (p) =>
      /** @type {SgpParticipant} */ ({
        puuid: p.puuid,
        gameName: p.riotIdGameName,
        tagLine: p.riotIdTagline,
        championId: p.championId,
        championName: p.championName,
        champLevel: p.champLevel,
        teamId: p.teamId,
        subteamId: id(p.playerSubteamId),
        win: p.win,
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        cs: p.totalMinionsKilled + p.neutralMinionsKilled,
        gold: p.goldEarned,
        damageToChampions: p.totalDamageDealtToChampions,
        visionScore: p.visionScore,
        largestMultiKill: p.largestMultiKill,
        items: [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.item6].map(id),
        spells: [id(p.summoner1Id) ?? id(p.spell1Id), id(p.summoner2Id) ?? id(p.spell2Id)],
        augments: [
          p.playerAugment1,
          p.playerAugment2,
          p.playerAugment3,
          p.playerAugment4,
          p.playerAugment5,
          p.playerAugment6,
        ]
          .map(id)
          .filter((value) => value !== null),
        runes: normaliseRunes(p.perks),
        position: p.teamPosition || null,
        stats: normaliseStats(p),
      }),
  )

const teamSchema = z
  .object({
    teamId: num,
    win: bool,
    bans: z.array(z.object({ championId: num })).catch([]),
    objectives: z.record(z.string(), z.object({ kills: num }).catch({ kills: 0 })).catch({}),
  })
  .transform((t) => ({
    teamId: t.teamId,
    win: t.win,
    bans: t.bans.map((b) => id(b.championId)).filter((v) => v !== null),
    objectives: Object.fromEntries(Object.entries(t.objectives).map(([k, v]) => [k, v.kills])),
  }))

// match-history-query SUMMARY: { games: [{ metadata, json }] }.
const matchSchema = z
  .object({
    metadata: z.object({ match_id: z.string().min(1) }),
    json: z.object({
      gameId: z.number().int(),
      queueId: z.number().int(),
      gameMode: str,
      mapId: num,
      gameCreation: z.number(),
      gameDuration: z.number().nonnegative(),
      gameEndTimestamp: num,
      gameVersion: str,
      gameType: str,
      teams: z.array(teamSchema).catch([]),
      participants: z.array(participantSchema),
    }),
  })
  .transform(({ metadata, json }) => ({
    matchId: metadata.match_id,
    gameId: json.gameId,
    queueId: json.queueId,
    gameMode: json.gameMode,
    mapId: json.mapId,
    startedAt: json.gameCreation,
    durationSec: json.gameDuration,
    // Older games may lack the end time; start plus duration is within seconds of it.
    endedAt: json.gameEndTimestamp || json.gameCreation + json.gameDuration * 1000,
    gameVersion: json.gameVersion,
    gameType: json.gameType,
    teams: json.teams,
    participants: json.participants,
  }))

export const matchHistorySchema = z
  .object({ games: z.array(matchSchema) })
  .transform((raw) => /** @type {SgpMatchHistoryPage} */ ({ games: raw.games }))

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
