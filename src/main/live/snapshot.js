import { z } from 'zod'

/**
 * The game's own picture of a running game (`/liveclientdata/allgamedata`), cut down to what the
 * item advice needs and in a shape of our own. Everything in it is what the player can see on the
 * Tab scoreboard and their own character sheet; nothing is hidden information.
 *
 * @typedef {Object} LivePlayer
 * @property {string} champion  The champion's name in the client's language.
 * @property {'mine' | 'enemy'} side
 * @property {boolean} isMe
 * @property {boolean} isDead
 * @property {number} level
 * @property {number} kills
 * @property {number} deaths
 * @property {number} assists
 * @property {string} position  `TOP`, `UTILITY` ... on Summoner's Rift; empty in other modes.
 * @property {number[]} items  Item ids (a stack counts once; consumables are left out).
 *
 * @typedef {Object} LiveSnapshot
 * @property {string} mode  The game's mode (`KIWI` is ARAM: Mayhem, `ARAM`, `CLASSIC` ...).
 * @property {number} time  Game time in seconds.
 * @property {number} gold  The player's current gold.
 * @property {Record<string, number>} stats  The player's own numbers (armor, magicResist ...).
 * @property {LivePlayer[]} players  All players; the player's own entry has `isMe`.
 */

const num = z.number().catch(0)

const rawPlayer = z.object({
  championName: z.string().catch(''),
  team: z.string().catch(''),
  position: z.string().catch(''),
  isDead: z.boolean().catch(false),
  level: num,
  riotId: z.string().catch(''),
  summonerName: z.string().catch(''),
  scores: z
    .object({ kills: num, deaths: num, assists: num })
    .catch({ kills: 0, deaths: 0, assists: 0 }),
  items: z
    .array(z.object({ itemID: z.number().int().positive(), consumable: z.boolean().catch(false) }))
    .catch([]),
})

const rawGame = z.object({
  activePlayer: z.object({
    currentGold: num,
    riotId: z.string().catch(''),
    summonerName: z.string().catch(''),
    championStats: z.record(z.string(), z.unknown()).catch({}),
  }),
  allPlayers: z.array(rawPlayer).min(1),
  gameData: z.object({ gameMode: z.string().catch(''), gameTime: num }),
})

// The stats worth telling the model about (the rest of the sheet is noise).
const STAT_KEYS = [
  'armor',
  'magicResist',
  'attackDamage',
  'abilityPower',
  'maxHealth',
  'abilityHaste',
  'attackSpeed',
  'lifeSteal',
  'omnivamp',
  'tenacity',
]

/**
 * @param {unknown} raw  The parsed answer of `/liveclientdata/allgamedata`.
 * @returns {LiveSnapshot | null}  null when it is not a game's picture (loading, wrong shape).
 */
export function parseSnapshot(raw) {
  const parsed = rawGame.safeParse(raw)
  if (!parsed.success) return null
  const { activePlayer, allPlayers, gameData } = parsed.data
  const same = (/** @type {string} */ a, /** @type {string} */ b) => a !== '' && a === b
  const me =
    allPlayers.find((p) => same(p.riotId, activePlayer.riotId)) ??
    allPlayers.find((p) => same(p.summonerName, activePlayer.summonerName))
  if (!me) return null
  /** @type {Record<string, number>} */
  const stats = {}
  for (const key of STAT_KEYS) {
    const value = activePlayer.championStats[key]
    if (typeof value === 'number' && Number.isFinite(value))
      stats[key] = Math.round(value * 100) / 100
  }
  return {
    mode: gameData.gameMode,
    time: gameData.gameTime,
    gold: Math.round(activePlayer.currentGold),
    stats,
    players: allPlayers.map((p) => ({
      champion: p.championName,
      side: p.team === me.team ? 'mine' : 'enemy',
      isMe: p === me,
      isDead: p.isDead,
      position: p.position,
      level: p.level,
      kills: p.scores.kills,
      deaths: p.scores.deaths,
      assists: p.scores.assists,
      items: p.items.filter((i) => !i.consumable).map((i) => i.itemID),
    })),
  }
}

/**
 * A short fingerprint of what the advice depends on: who plays, and what everyone owns. It changes
 * when someone buys or sells, not when gold or the clock tick.
 *
 * @param {LiveSnapshot} snapshot
 */
export const itemSignature = (snapshot) =>
  snapshot.players
    .map((p) => `${p.champion}:${p.isMe ? '*' : ''}${[...p.items].sort((a, b) => a - b).join(',')}`)
    .join('|')
