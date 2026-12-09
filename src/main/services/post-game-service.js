import { EventEmitter } from 'node:events'
import { z } from 'zod'
import { COVERED_STAT_FIELDS, parseDetailedStats } from '../sgp/schemas.js'
import { MAYHEM_GAME_MODE } from './mayhem-service.js'
import { buildTimeline } from './post-game-timeline.js'

/** @typedef {import('./client-state-service.js').ClientStateService} ClientStateService */
/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */
/** @typedef {import('./post-game-timeline.js').PostGameTimeline} PostGameTimeline */

/**
 * One of the ten players, as the current match page lists them.
 *
 * @typedef {Object} RosterPlayer
 * @property {'mine' | 'theirs'} team
 * @property {'player' | 'bot' | 'hidden'} kind  `player`: the client names them (`puuid`,
 *   `gameName`, `tagLine` set). `bot`: a bot. `hidden`: no name given; nothing is kept or looked up.
 * @property {boolean} isMe
 * @property {number | null} championId
 * @property {string | null} position
 * @property {string | null} puuid
 * @property {string | null} gameName
 * @property {string | null} tagLine
 */

/**
 * One player's line of the summary.
 *
 * @typedef {Object} PostGamePlayer
 * @property {number} championId
 * @property {number} level
 * @property {number} kills
 * @property {number} deaths
 * @property {number} assists
 * @property {number} cs  Minions plus neutral monsters.
 * @property {number} gold
 * @property {number} damage  Damage dealt to champions.
 * @property {number} damageTaken
 * @property {number} healing
 * @property {number} vision
 * @property {number} turrets  Turrets taken down.
 * @property {number} multiKill  Largest multi-kill (1 = none).
 * @property {number[]} items  Item ids in the slots, without empty ones.
 * @property {number[]} spells
 * @property {number[]} augments  ARAM: Mayhem augment ids, without empty ones.
 * @property {import('../sgp/types.js').SgpParticipantStats} stats  The rest of the stats, for the
 *   full stats table (the same shape the match history detail uses).
 * @property {import('../sgp/types.js').SgpExtraStats} extra  Every other number and flag the
 *   client gave, by field name, for the in-depth view.
 *
 * One of the ten players with their numbers, for the post-game tables and graphs.
 *
 * @typedef {PostGamePlayer & {
 *   team: 'mine' | 'theirs',
 *   side: 'blue' | 'red' | null,  The map side (team 100 is blue, 200 is red).
 *   isMe: boolean,
 *   puuid: string | null,
 *   kind: 'player' | 'bot' | 'hidden',
 *   gameName: string | null,
 *   tagLine: string | null,
 * }} BoardPlayer
 *
 * @typedef {Object} PostGameSummary
 * @property {number} gameId
 * @property {string} mode  The client's game mode, e.g. `KIWI` (ARAM: Mayhem), `ARAM`.
 * @property {string} queueType
 * @property {string} gameType
 * @property {boolean} mayhem
 * @property {number} durationSec
 * @property {number} endedAt  Epoch milliseconds, 0 when unknown.
 * @property {boolean} win
 * @property {boolean} remake  Ended by an early surrender.
 * @property {string} puuid  The player's (the timeline is matched to them by it).
 * @property {PostGamePlayer} me
 * @property {{ kills: number, damage: number, gold: number }} team  The player's team in total.
 * @property {RosterPlayer[]} players  Everyone in the game, both teams, as the client names them.
 * @property {BoardPlayer[]} board  The same ten with their numbers, your team first.
 * @property {'client' | 'history'} source  Where the numbers came from: the client's end-of-game
 *   block, or (when the client never got to it) its match history record of the game.
 * @property {PostGameTimeline | null} timeline  Progress over time for the charts; null until it
 *   arrives (a moment after the rest) or when the client has none.
 *
 * @typedef {Object} PostGameState
 * @property {'none' | 'loading' | 'ready' | 'failed'} status
 *   none: no game finished since the app started. loading: the game ended, the client has not
 *   given its numbers yet. ready: `summary` is the last game. failed: the numbers never came.
 * @property {PostGameSummary | null} summary  The last finished game (kept until the next one).
 * @property {number} seq  Counts every new summary, so the UI can tell a new game from the same.
 */

const EOG_URI = '/lol-end-of-game/v1/eog-stats-block'
const TIMELINE_URI = '/lol-match-history/v1/game-timelines'
const GAME_URI = '/lol-match-history/v1/games'
// The numbers show up once the phase is EndOfGame; before it the client answers 404.
const AFTER_GAME_PHASES = new Set(['PreEndOfGame', 'WaitingForStats', 'EndOfGame'])
// The numbers only come at EndOfGame, after WaitingForStats and PreEndOfGame, which can take a
// while (and a reconnect first): about three minutes of asking in all.
const ATTEMPTS = 120
const RETRY_MS = 1500
// The progress over time can come a little after the end-of-game numbers.
const TIMELINE_ATTEMPTS = 8
// The client can get stuck before the post-game screen and never give the numbers. After this
// many tries (about 45 s) the game's match history record is used instead, tried every few tries.
const RECORD_AFTER = 30
const RECORD_EVERY = 4
const RECORD_FINAL_TRIES = 5
const RECORD_URI = '/lol-match-history/v1/games'
const SESSION_URI = '/lol-gameflow/v1/session'
const RECENT_URI =
  '/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=1'

const num = z.number().catch(0)

// Fields the full stats view leaves out: ids, items, runes and the like, and what the table
// already shows another way. The client sends each number twice (UPPER_SNAKE and camelCase); only
// the camelCase ones are read.
const SHOWN_ELSEWHERE = new Set([
  'kills',
  'deaths',
  'assists',
  'champLevel',
  'goldEarned',
  'totalMinionsKilled',
  'neutralMinionsKilled',
  'totalDamageDealtToChampions',
  'visionScore',
])
const NOT_A_STAT =
  /^(perk|playerScore\d|item\d|playerAugment|participantId|playerSubteamId|subteam|championId|teamId|spell|summoner|win$|puuid|profileIcon)/

/**
 * Every number and flag of a player's stats that is not shown elsewhere, by field name.
 *
 * @param {unknown} raw
 * @returns {import('../sgp/types.js').SgpExtraStats}
 */
export function extraStats(raw) {
  /** @type {import('../sgp/types.js').SgpExtraStats} */
  const out = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [key, value] of Object.entries(raw)) {
    if (!/^[a-z][A-Za-z0-9]*$/.test(key) || NOT_A_STAT.test(key)) continue
    if (COVERED_STAT_FIELDS.has(key) || SHOWN_ELSEWHERE.has(key)) continue
    if (typeof value === 'number' && Number.isFinite(value)) out[key] = value
    else if (typeof value === 'boolean') out[key] = value
  }
  return out
}
const STATS_FIELDS = /** @type {const} */ ([
  'kills',
  'deaths',
  'assists',
  'champLevel',
  'totalMinionsKilled',
  'neutralMinionsKilled',
  'goldEarned',
  'totalDamageDealtToChampions',
  'totalDamageTaken',
  'totalHeal',
  'visionScore',
  'turretTakedowns',
  'largestMultiKill',
  'playerAugment1',
  'playerAugment2',
  'playerAugment3',
  'playerAugment4',
  'playerAugment5',
  'playerAugment6',
])
const statsSchema = z.object(Object.fromEntries(STATS_FIELDS.map((key) => [key, num])))

const playerSchema = z.object({
  puuid: z.string().catch(''),
  riotIdGameName: z.string().catch(''),
  riotIdTagLine: z.string().catch(''),
  botPlayer: z.boolean().catch(false),
  selectedPosition: z.string().catch(''),
  championId: num,
  level: num,
  items: z.array(z.number()).catch([]),
  spell1Id: num,
  spell2Id: num,
  isLocalPlayer: z.boolean().catch(false),
  stats: z.unknown(),
})

const blockSchema = z.object({
  gameId: z.number(),
  gameMode: z.string().catch(''),
  queueType: z.string().catch(''),
  gameType: z.string().catch(''),
  gameLength: num,
  endOfGameTimestamp: num,
  gameEndedInEarlySurrender: z.boolean().catch(false),
  localPlayer: playerSchema,
  teams: z
    .array(
      z.object({
        isWinningTeam: z.boolean().catch(false),
        teamId: z.number().catch(0),
        players: z.array(playerSchema).catch([]),
      }),
    )
    .catch([]),
})

/** @param {z.infer<typeof playerSchema>} player @returns {PostGamePlayer} */
function toPlayer(player) {
  // A player whose stats are missing or odd counts as zeros rather than failing the summary.
  const parsed = statsSchema.safeParse(player.stats ?? {})
  const s = parsed.success
    ? parsed.data
    : /** @type {Record<(typeof STATS_FIELDS)[number], number>} */ (
        Object.fromEntries(STATS_FIELDS.map((key) => [key, 0]))
      )
  return {
    championId: player.championId,
    level: s.champLevel || player.level,
    kills: s.kills,
    deaths: s.deaths,
    assists: s.assists,
    cs: s.totalMinionsKilled + s.neutralMinionsKilled,
    gold: s.goldEarned,
    damage: s.totalDamageDealtToChampions,
    damageTaken: s.totalDamageTaken,
    healing: s.totalHeal,
    vision: s.visionScore,
    turrets: s.turretTakedowns,
    multiKill: s.largestMultiKill,
    items: player.items.filter((id) => id > 0),
    spells: [player.spell1Id, player.spell2Id].filter((id) => id > 0),
    augments: [
      s.playerAugment1,
      s.playerAugment2,
      s.playerAugment3,
      s.playerAugment4,
      s.playerAugment5,
      s.playerAugment6,
    ].filter((id) => id > 0),
    stats: parseDetailedStats(player.stats),
    extra: extraStats(player.stats),
  }
}

/**
 * @param {z.infer<typeof playerSchema>} p
 * @param {'mine' | 'theirs'} team
 * @param {string} myPuuid
 * @returns {RosterPlayer}
 */
function toRosterPlayer(p, team, myPuuid) {
  const named = p.puuid !== '' && p.riotIdGameName !== '' && p.riotIdTagLine !== ''
  return {
    team,
    kind: p.botPlayer ? 'bot' : named ? 'player' : 'hidden',
    isMe: p.isLocalPlayer || (p.puuid !== '' && p.puuid === myPuuid),
    championId: p.championId > 0 ? p.championId : null,
    position: p.selectedPosition || null,
    puuid: named && !p.botPlayer ? p.puuid : null,
    gameName: named && !p.botPlayer ? p.riotIdGameName : null,
    tagLine: named && !p.botPlayer ? p.riotIdTagLine : null,
  }
}

/**
 * The summary for the client's end-of-game block. Null when it is not a finished game of this
 * player's (missing game id or local player).
 *
 * @param {unknown} raw
 * @returns {PostGameSummary | null}
 */
export function parsePostGame(raw) {
  const parsed = blockSchema.safeParse(raw)
  if (!parsed.success) return null
  const block = parsed.data
  const me = toPlayer(block.localPlayer)
  // The player's team: the one holding them (the local flag is on the copy inside the team).
  const team =
    block.teams.find((t) =>
      t.players.some((p) => p.isLocalPlayer || (p.puuid && p.puuid === block.localPlayer.puuid)),
    ) ?? null
  const mates = (team?.players ?? []).map(toPlayer)
  const sum = (/** @type {(p: PostGamePlayer) => number} */ pick) =>
    mates.reduce((total, p) => total + pick(p), 0)
  const roster = block.teams.flatMap((t) =>
    t.players.map((p) =>
      toRosterPlayer(p, t === team ? 'mine' : 'theirs', block.localPlayer.puuid),
    ),
  )
  return {
    gameId: block.gameId,
    mode: block.gameMode,
    queueType: block.queueType,
    gameType: block.gameType,
    mayhem: block.gameMode === MAYHEM_GAME_MODE,
    durationSec: block.gameLength,
    endedAt: block.endOfGameTimestamp,
    win: team?.isWinningTeam ?? false,
    remake: block.gameEndedInEarlySurrender,
    puuid: block.localPlayer.puuid,
    me,
    team: mates.length
      ? { kills: sum((p) => p.kills), damage: sum((p) => p.damage), gold: sum((p) => p.gold) }
      : { kills: me.kills, damage: me.damage, gold: me.gold },
    players: roster,
    board: mineFirst(
      block.teams
        .flatMap((t) => t.players.map((p) => ({ p, teamId: t.teamId })))
        .map(({ p, teamId }, i) => toBoardPlayer(toPlayer(p), roster[i], teamId)),
    ),
    source: 'client',
    timeline: null,
  }
}

/**
 * @param {PostGamePlayer} stats
 * @param {RosterPlayer} who
 * @param {number} teamId
 * @returns {BoardPlayer}
 */
const toBoardPlayer = (stats, who, teamId) => ({
  ...stats,
  team: who.team,
  side: teamId === 100 ? 'blue' : teamId === 200 ? 'red' : null,
  isMe: who.isMe,
  puuid: who.puuid,
  kind: who.kind,
  gameName: who.gameName,
  tagLine: who.tagLine,
})

/** Your team first, in the order the client lists them. @param {BoardPlayer[]} board */
const mineFirst = (board) => [
  ...board.filter((p) => p.team === 'mine'),
  ...board.filter((p) => p.team !== 'mine'),
]

const recordPlayerSchema = z.object({
  participantId: z.number(),
  teamId: z.number().catch(0),
  championId: num,
  spell1Id: num,
  spell2Id: num,
  stats: z.record(z.string(), z.unknown()).catch({}),
})
const recordSchema = z.object({
  gameId: z.number(),
  gameMode: z.string().catch(''),
  gameType: z.string().catch(''),
  queueId: num,
  gameCreation: num,
  gameDuration: num,
  participants: z.array(recordPlayerSchema).min(1),
  participantIdentities: z
    .array(
      z.object({
        participantId: z.number(),
        player: z
          .object({
            puuid: z.string().catch(''),
            gameName: z.string().catch(''),
            tagLine: z.string().catch(''),
          })
          .catch({ puuid: '', gameName: '', tagLine: '' }),
      }),
    )
    .catch([]),
})

/**
 * The summary from the client's match history record of the game, for when the end-of-game block
 * never comes (the client can get stuck before the post-game screen). Same numbers, a few fewer
 * fields. Null when it is not a record with this player in it.
 *
 * @param {unknown} raw  `/lol-match-history/v1/games/{gameId}`
 * @param {string} myPuuid
 * @returns {PostGameSummary | null}
 */
export function parseGameRecord(raw, myPuuid) {
  const parsed = recordSchema.safeParse(raw)
  if (!parsed.success || !myPuuid) return null
  const game = parsed.data
  const meId = game.participantIdentities.find((i) => i.player.puuid === myPuuid)?.participantId
  const meRecord = game.participants.find((p) => p.participantId === meId)
  if (!meRecord) return null
  /** @param {z.infer<typeof recordPlayerSchema>} p */
  const player = (p) => {
    const s = p.stats
    return toPlayer({
      puuid: '',
      championId: p.championId,
      level: Number(s.champLevel) || 0,
      items: [0, 1, 2, 3, 4, 5, 6].map((i) => Number(s[`item${i}`]) || 0),
      spell1Id: p.spell1Id,
      spell2Id: p.spell2Id,
      isLocalPlayer: false,
      // the record calls these turretKills, the end-of-game block turretTakedowns
      stats: { ...s, turretTakedowns: s.turretTakedowns ?? s.turretKills },
    })
  }
  const me = player(meRecord)
  const mates = game.participants.filter((p) => p.teamId === meRecord.teamId).map(player)
  const sum = (/** @type {(p: PostGamePlayer) => number} */ pick) =>
    mates.reduce((total, p) => total + pick(p), 0)
  const roster = game.participants.map((p) => {
    const who = game.participantIdentities.find((i) => i.participantId === p.participantId)?.player
    const named = !!who && who.puuid !== '' && who.gameName !== '' && who.tagLine !== ''
    return /** @type {RosterPlayer} */ ({
      team: p.teamId === meRecord.teamId ? 'mine' : 'theirs',
      kind: named ? 'player' : 'hidden',
      isMe: p.participantId === meId,
      championId: p.championId > 0 ? p.championId : null,
      position: null,
      puuid: named ? who?.puuid : null,
      gameName: named ? who?.gameName : null,
      tagLine: named ? who?.tagLine : null,
    })
  })
  return {
    gameId: game.gameId,
    mode: game.gameMode,
    queueType: String(game.queueId),
    gameType: game.gameType,
    mayhem: game.gameMode === MAYHEM_GAME_MODE,
    durationSec: game.gameDuration,
    endedAt: game.gameCreation > 0 ? game.gameCreation + game.gameDuration * 1000 : 0,
    win: meRecord.stats.win === true,
    remake: meRecord.stats.gameEndedInEarlySurrender === true,
    puuid: myPuuid,
    me,
    team: { kills: sum((p) => p.kills), damage: sum((p) => p.damage), gold: sum((p) => p.gold) },
    players: roster,
    board: mineFirst(
      game.participants.map((p, i) => toBoardPlayer(player(p), roster[i], p.teamId)),
    ),
    source: 'history',
    timeline: null,
  }
}

/**
 * Takes the finished game's numbers from the client when the game ends and keeps them for the
 * "Post-game" page. Read-only: the client's own end-of-game data, nothing is sent anywhere.
 *
 * @param {{
 *   lcu: Pick<LcuClient, 'get'>,
 *   clientState: Pick<ClientStateService, 'get' | 'onChange'>,
 *   wait?: (ms: number) => Promise<void>,
 *   log?: (message: string) => void,
 * }} deps
 */
export function createPostGameService({
  lcu,
  clientState,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  log = (message) => console.warn(message),
}) {
  const emitter = new EventEmitter()
  /** @type {PostGameState} */
  let state = { status: 'none', summary: null, seq: 0 }
  /** @param {Partial<PostGameState>} patch */
  function set(patch) {
    const next = { ...state, ...patch }
    if (next.status === state.status && next.summary === state.summary && next.seq === state.seq) {
      return
    }
    state = next
    emitter.emit('change', state)
  }

  // A fetch loop runs while the client is in the after-game phases. A phase it has not tried yet
  // (EndOfGame after PreEndOfGame) starts a new one when the last has ended.
  let fetching = false
  /** @type {string | null} */
  let handledPhase = null
  // The numbers were taken; the rest of the after-game phases need no more asking.
  let done = false

  /**
   * The charts' data, best effort: the page already has the rest, so a failure only leaves the
   * charts out.
   *
   * @param {PostGameSummary} summary
   */
  async function loadTimeline(summary) {
    for (let attempt = 0; attempt < TIMELINE_ATTEMPTS; attempt++) {
      try {
        const [raw, game] = await Promise.all([
          lcu.get(`${TIMELINE_URI}/${summary.gameId}`),
          lcu.get(`${GAME_URI}/${summary.gameId}`),
        ])
        const timeline = buildTimeline(raw, game, summary.puuid)
        if (timeline) {
          // Only if it is still the last game on the page.
          if (state.summary?.gameId === summary.gameId) {
            set({ summary: { ...state.summary, timeline } })
          }
          return
        }
      } catch {
        // not there yet
      }
      await wait(RETRY_MS)
    }
  }

  /** @param {PostGameSummary} summary */
  async function take(summary) {
    done = true
    // The same game again (the app was restarted on the post-game screen): no news.
    if (state.summary?.gameId === summary.gameId) {
      set({ status: 'ready' })
      return
    }
    set({ status: 'ready', summary, seq: state.seq + 1 })
    await loadTimeline(summary)
  }

  /** The game just played, from the client's match history record; null if not there (yet). */
  async function fromRecord() {
    const puuid = clientState.get().summoner?.puuid
    if (!puuid) return null
    try {
      let gameId = (await lcu.get(SESSION_URI).catch(() => null))?.gameData?.gameId
      if (!Number.isInteger(gameId)) {
        gameId = (await lcu.get(RECENT_URI))?.games?.games?.[0]?.gameId
      }
      if (!Number.isInteger(gameId)) return null
      return parseGameRecord(await lcu.get(`${RECORD_URI}/${gameId}`), puuid)
    } catch {
      return null
    }
  }

  async function fetchLoop() {
    fetching = true
    handledPhase = clientState.get().phase
    set({ status: 'loading' })
    try {
      for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
        if (!AFTER_GAME_PHASES.has(clientState.get().phase ?? '')) break
        const summary = await lcu
          .get(EOG_URI)
          .then(parsePostGame)
          .catch(() => null)
        if (summary) return await take(summary)
        if (attempt >= RECORD_AFTER && attempt % RECORD_EVERY === 0) {
          const record = await fromRecord()
          if (record) return await take(record)
        }
        await wait(RETRY_MS)
      }
      // The client never gave the numbers (stuck, or it moved on): the record of the game, which
      // can take a few seconds to appear.
      for (let attempt = 0; attempt < RECORD_FINAL_TRIES && !done; attempt++) {
        const record = await fromRecord()
        if (record) return await take(record)
        await wait(RETRY_MS)
      }
      set({ status: state.summary ? 'ready' : 'failed' })
      if (!state.summary) log('The client gave no end-of-game numbers.')
    } finally {
      fetching = false
    }
  }

  /**
   * Debug mode: the last finished game from the client's match history, shown as if it had just
   * ended. Null when the client has none.
   */
  async function loadLast() {
    const puuid = clientState.get().summoner?.puuid
    if (!puuid) return null
    try {
      const gameId = (await lcu.get(RECENT_URI))?.games?.games?.[0]?.gameId
      if (!Number.isInteger(gameId)) return null
      const summary = parseGameRecord(await lcu.get(`${RECORD_URI}/${gameId}`), puuid)
      if (!summary) return null
      set({ status: 'ready', summary, seq: state.seq + 1 })
      void loadTimeline(summary)
      return summary
    } catch {
      return null
    }
  }

  function evaluate() {
    const phase = clientState.get().phase
    if (!phase || !AFTER_GAME_PHASES.has(phase)) {
      handledPhase = null
      done = false
      return
    }
    if (!fetching && !done && handledPhase !== phase) void fetchLoop()
  }
  clientState.onChange(evaluate)
  evaluate()

  return {
    /** @returns {PostGameState} */
    get: () => state,
    loadLast,
    /**
     * @param {(state: PostGameState) => void} listener
     * @returns {() => void} unsubscribe
     */
    onChange(listener) {
      emitter.on('change', listener)
      return () => emitter.off('change', listener)
    },
  }
}

/** @typedef {ReturnType<typeof createPostGameService>} PostGameService */
