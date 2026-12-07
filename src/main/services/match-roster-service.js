import { EventEmitter } from 'node:events'

/** @typedef {import('./champ-select-service.js').ChampSelectService} ChampSelectService */
/** @typedef {import('./champ-select-service.js').ChampSelectPlayer} ChampSelectPlayer */
/** @typedef {import('./post-game-service.js').PostGameService} PostGameService */
/** @typedef {import('./post-game-service.js').RosterPlayer} RosterPlayer */
/** @typedef {import('./client-state-service.js').ClientStateService} ClientStateService */
/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */
/** @typedef {import('../live/client.js').LiveClient} LiveClient */

/**
 * The ten players of the match the player is in or just played, from the champion select until the
 * next one starts.
 *
 * @typedef {Object} MatchRoster
 * @property {'none' | 'champ-select' | 'game' | 'after'} source  Where the list came from last: the
 *   champion select, the running game, or the finished game's numbers.
 * @property {number | null} queueId  The match's queue (the champion select tells it; for a game
 *   seen only afterwards it is worked out from the mode, or null).
 * @property {RosterPlayer[]} players
 */

/** @type {MatchRoster} */
export const NO_ROSTER = Object.freeze({ source: 'none', queueId: null, players: [] })

// A queue to compare a finished game's mode with, when its own queue is not known.
const MODE_QUEUE = /** @type {Record<string, number>} */ ({ KIWI: 2400, ARAM: 450 })

const SESSION_URI = '/lol-gameflow/v1/session'
const PLAYERLIST_URI = '/liveclientdata/playerlist'
// The game's local API answers a few seconds into the loading screen: ask every few seconds.
const LIVE_ATTEMPTS = 40
const LIVE_RETRY_MS = 3000
const IN_GAME_PHASES = new Set(['GameStart', 'InProgress', 'Reconnect'])

/**
 * The two teams of a running game, from the client's gameflow session: who is on each (by id) and
 * their champions. The session gives no names for anyone, so it adds nothing but champions, and
 * the ids are only used to tell which entry is whom (never to look anyone up).
 *
 * @param {any} session
 * @param {string} myPuuid
 * @returns {{ queueId: number | null, mine: GameEntry[], theirs: GameEntry[] } | null}
 *   Null when the session has no teams or the player is in neither.
 *
 * @typedef {{ puuid: string, championId: number | null, bot: boolean }} GameEntry
 */
export function parseGameTeams(session, myPuuid) {
  const data = session?.gameData
  const toEntries = (/** @type {unknown} */ list) =>
    Array.isArray(list)
      ? list.map((p) => ({
          puuid: typeof p?.puuid === 'string' ? p.puuid : '',
          championId: Number.isInteger(p?.championId) && p.championId > 0 ? p.championId : null,
          // Bots have no summoner of their own.
          bot: p?.summonerId === 0,
        }))
      : []
  const one = toEntries(data?.teamOne)
  const two = toEntries(data?.teamTwo)
  const inOne = one.some((p) => myPuuid && p.puuid === myPuuid)
  const inTwo = two.some((p) => myPuuid && p.puuid === myPuuid)
  if (!inOne && !inTwo) return null
  const queue = data?.queue?.id
  return {
    queueId: Number.isInteger(queue) && queue > 0 ? queue : null,
    mine: inOne ? one : two,
    theirs: inOne ? two : one,
  }
}

/**
 * The roster during a game: your team as the champion select named it (champions updated), the
 * other team as champions only (the client names nobody in the session).
 *
 * @param {RosterPlayer[]} previous
 * @param {NonNullable<ReturnType<typeof parseGameTeams>>} teams
 * @param {{ puuid: string, gameName: string, tagLine: string } | null} me
 * @returns {RosterPlayer[]}
 */
export function gamePlayers(previous, teams, me) {
  /** @type {RosterPlayer[]} */
  const mine = []
  const used = new Set()
  for (const entry of teams.mine) {
    const known = previous.find((p) => p.team === 'mine' && p.puuid && p.puuid === entry.puuid)
    if (known) {
      used.add(known)
      mine.push({ ...known, championId: entry.championId ?? known.championId })
    } else if (me && entry.puuid === me.puuid) {
      mine.push({
        team: 'mine',
        kind: 'player',
        isMe: true,
        championId: entry.championId,
        position: null,
        puuid: me.puuid,
        gameName: me.gameName,
        tagLine: me.tagLine,
      })
    } else {
      mine.push({
        team: 'mine',
        kind: entry.bot ? 'bot' : 'hidden',
        isMe: false,
        championId: entry.championId,
        position: null,
        puuid: null,
        gameName: null,
        tagLine: null,
      })
    }
  }
  // Keep the order the champion select had.
  const order = (/** @type {RosterPlayer} */ p) => {
    const i = previous.findIndex((q) => q.team === 'mine' && q.puuid && q.puuid === p.puuid)
    return i === -1 ? Infinity : i
  }
  mine.sort((a, b) => order(a) - order(b))
  const theirs = teams.theirs.map(
    (entry) =>
      /** @type {RosterPlayer} */ ({
        team: 'theirs',
        kind: entry.bot ? 'bot' : 'hidden',
        isMe: false,
        championId: entry.championId,
        position: null,
        puuid: null,
        gameName: null,
        tagLine: null,
      }),
  )
  return [...mine, ...theirs]
}

/**
 * The players the game itself names, from the Live Client Data API: the names it shows the player.
 * An entry counts as named only when the game gives a Riot ID with a tag that is consistent, that is
 * not just the champion's name (what the game shows for a player who hides their name) and that is
 * not a bot. Anyone else is left out: nothing is guessed for them.
 *
 * @param {unknown} raw  `/liveclientdata/playerlist`
 * @returns {LiveEntry[]}
 *
 * @typedef {{ team: string, championName: string, rawChampion: string, gameName: string, tagLine: string }} LiveEntry
 */
export function parseLivePlayers(raw) {
  if (!Array.isArray(raw)) return []
  /** @type {LiveEntry[]} */
  const entries = []
  for (const p of raw) {
    const gameName = typeof p?.riotIdGameName === 'string' ? p.riotIdGameName : ''
    const tagLine = typeof p?.riotIdTagLine === 'string' ? p.riotIdTagLine : ''
    const championName = typeof p?.championName === 'string' ? p.championName : ''
    if (
      p?.isBot === true ||
      gameName === '' ||
      tagLine === '' ||
      gameName === championName ||
      (typeof p?.riotId === 'string' && p.riotId !== `${gameName}#${tagLine}`)
    ) {
      continue
    }
    const rawChampion = String(p?.rawChampionName ?? '').replace('game_character_displayname_', '')
    entries.push({ team: String(p?.team ?? ''), championName, rawChampion, gameName, tagLine })
  }
  return entries
}

/**
 * The finished game's list, keeping the names the match already had. The client's end-of-game list
 * leaves out players it hides, but the game itself may have named them (see `addNames`): such a
 * player stays named when exactly one player of the same team on the old list has the same
 * champion and a name. Anyone else stays as the client gives them.
 *
 * @param {RosterPlayer[]} previous
 * @param {RosterPlayer[]} players
 * @returns {RosterPlayer[]}
 */
export function keepKnownNames(previous, players) {
  return players.map((p) => {
    if (p.kind !== 'hidden' || p.championId === null) return p
    const same = (/** @type {RosterPlayer} */ q) =>
      q.team === p.team && q.championId === p.championId
    const named = previous.filter((q) => same(q) && q.kind === 'player' && q.puuid)
    const unnamed = players.filter((q) => same(q))
    // Only when it is not a guess: one named player there, and one player with that champion here.
    if (named.length !== 1 || unnamed.length !== 1 || previous.filter(same).length !== 1) return p
    const { puuid, gameName, tagLine } = named[0]
    return { ...p, kind: 'player', puuid, gameName, tagLine }
  })
}

/**
 * The finished game's list in the order the page already shows, so the cards do not jump when the
 * game ends. A player is found on the old list by their id, or else by team and champion (when that
 * is one player); anyone not found goes last, in the client's order.
 *
 * @param {RosterPlayer[]} previous
 * @param {RosterPlayer[]} players
 * @returns {RosterPlayer[]}
 */
export function inShownOrder(previous, players) {
  const position = (/** @type {RosterPlayer} */ p) => {
    if (p.puuid) {
      const i = previous.findIndex((q) => q.puuid === p.puuid)
      if (i !== -1) return i
    }
    const same = previous.filter((q) => q.team === p.team && q.championId === p.championId)
    return p.championId !== null && same.length === 1 ? previous.indexOf(same[0]) : Infinity
  }
  return players
    .map((p, i) => ({ p, i, at: position(p) }))
    .sort((x, y) => x.at - y.at || x.i - y.i)
    .map((x) => x.p)
}

/** @param {ChampSelectPlayer} p @returns {RosterPlayer} */
const fromChampSelect = (p) => ({
  team: p.team,
  kind: p.kind,
  isMe: p.isMe,
  championId: p.championId,
  position: p.position,
  puuid: p.puuid,
  gameName: p.gameName,
  tagLine: p.tagLine,
})

/**
 * Follows the match: the champion select fills the roster, a finished game replaces it with both
 * teams as the client names them, and the next champion select starts it over. The list is only
 * in memory. Players the client does not name stay unnamed, whichever source they come from.
 *
 * @param {{
 *   champSelect: Pick<ChampSelectService, 'get' | 'onChange'>,
 *   postGame: Pick<PostGameService, 'get' | 'onChange'>,
 *   clientState: Pick<ClientStateService, 'get' | 'onChange'>,
 *   lcu: Pick<LcuClient, 'get'>,
 *   live: Pick<LiveClient, 'get'>,
 *   championNames: () => Promise<Record<number, string>>,
 *   championAliases: () => Promise<{ id: number, alias: string }[]>,
 *   findPlayer: (riotId: string) => Promise<{ puuid: string }>,
 *   wait?: (ms: number) => Promise<void>,
 * }} deps
 */
export function createMatchRosterService({
  champSelect,
  postGame,
  clientState,
  lcu,
  live,
  championNames,
  championAliases,
  findPlayer,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  const emitter = new EventEmitter()
  /** @type {MatchRoster} */
  let state = NO_ROSTER
  // The last finished game already put in the roster.
  let lastSeq = postGame.get().seq

  /** @param {MatchRoster} next */
  function set(next) {
    if (JSON.stringify(next) === JSON.stringify(state)) return
    state = next
    emitter.emit('change', state)
  }

  /** @param {import('./champ-select-service.js').ChampSelectState} cs */
  function fromState(cs) {
    // Only a running champion select writes the roster; when it ends the list stays as it was.
    if (!cs.active || cs.players.length === 0) return
    set({ source: 'champ-select', queueId: cs.queueId, players: cs.players.map(fromChampSelect) })
  }

  /** @param {import('./post-game-service.js').PostGameState} pg */
  function fromPostGame(pg) {
    if (pg.status !== 'ready' || !pg.summary || pg.seq <= lastSeq) return
    lastSeq = pg.seq
    const { summary } = pg
    if (summary.players.length === 0) return
    const queueId =
      state.source !== 'none'
        ? state.queueId
        : Number.isInteger(Number(summary.queueType)) && Number(summary.queueType) > 0
          ? Number(summary.queueType)
          : (MODE_QUEUE[summary.mode] ?? null)
    set({
      source: 'after',
      queueId,
      players: inShownOrder(state.players, keepKnownNames(state.players, summary.players)),
    })
  }

  // The game: read the session once per time the client enters a game phase (a reconnect too).
  /** @type {string | null} */
  let readPhase = null
  async function fromGame() {
    const phase = clientState.get().phase
    if (!phase || !IN_GAME_PHASES.has(phase)) {
      readPhase = null
      return
    }
    if (readPhase === phase) return
    readPhase = phase
    const summoner = clientState.get().summoner
    if (!summoner) return
    try {
      const teams = parseGameTeams(await lcu.get(SESSION_URI), summoner.puuid)
      // A game phase may have ended while the session was read.
      if (!teams || !IN_GAME_PHASES.has(clientState.get().phase ?? '')) return
      set({
        source: 'game',
        queueId: teams.queueId ?? state.queueId,
        players: gamePlayers(state.players, teams, summoner),
      })
    } catch {
      // the champion select's list stays
      return
    }
    void addNames(phase)
  }

  /**
   * Names the players the game itself names (its Live Client Data list), once the game answers.
   * Each is matched to the one unnamed player with that champion; an ambiguous or unresolvable one
   * stays unnamed.
   *
   * @param {string} forPhase
   */
  async function addNames(forPhase) {
    const stillHere = () => readPhase === forPhase && state.source === 'game'
    /** @type {LiveEntry[]} */
    let entries = []
    for (let attempt = 0; attempt < LIVE_ATTEMPTS; attempt++) {
      if (!stillHere()) return
      try {
        entries = parseLivePlayers(await live.get(PLAYERLIST_URI))
        break
      } catch {
        await wait(LIVE_RETRY_MS)
      }
    }
    if (entries.length === 0 || !stillHere()) return
    /** @type {Map<string, number | null>} */
    const idByKey = new Map()
    /** @type {Map<string, number | null>} */
    const idByName = new Map()
    try {
      // The game gives the champion's English key (`rawChampionName`) and its name in the game's
      // language. Names can repeat in a language, so the key is tried first.
      const [aliases, names] = await Promise.all([championAliases(), championNames()])
      const key = (/** @type {string} */ text) => text.toLowerCase().replace(/[^a-z0-9]/g, '')
      for (const { id, alias } of aliases) {
        idByKey.set(key(alias), idByKey.has(key(alias)) ? null : id)
      }
      for (const [id, name] of Object.entries(names)) {
        idByName.set(name, idByName.has(name) ? null : Number(id))
      }
    } catch {
      return
    }
    const keyOf = (/** @type {string} */ text) => text.toLowerCase().replace(/[^a-z0-9]/g, '')
    const me = clientState.get().summoner
    for (const entry of entries) {
      if (me && entry.gameName === me.gameName && entry.tagLine === me.tagLine) continue
      const championId = idByKey.get(keyOf(entry.rawChampion)) || idByName.get(entry.championName)
      if (!championId || !stillHere()) continue
      // The player with this champion who is still unnamed: exactly one, or it is not guessed.
      const open = state.players.filter((p) => p.kind === 'hidden' && p.championId === championId)
      if (open.length !== 1) continue
      let found
      try {
        found = await findPlayer(`${entry.gameName}#${entry.tagLine}`)
      } catch {
        continue
      }
      if (!found?.puuid || !stillHere()) continue
      const target = open[0]
      set({
        ...state,
        players: state.players.map((p) =>
          p === target
            ? {
                ...p,
                kind: 'player',
                puuid: found.puuid,
                gameName: entry.gameName,
                tagLine: entry.tagLine,
              }
            : p,
        ),
      })
    }
  }

  champSelect.onChange(fromState)
  postGame.onChange(fromPostGame)
  clientState.onChange(() => void fromGame())
  fromState(champSelect.get())
  void fromGame()

  return {
    /** @returns {MatchRoster} */
    get: () => state,
    /**
     * @param {(roster: MatchRoster) => void} listener
     * @returns {() => void} unsubscribe
     */
    onChange(listener) {
      emitter.on('change', listener)
      return () => emitter.off('change', listener)
    },
  }
}

/** @typedef {ReturnType<typeof createMatchRosterService>} MatchRosterService */
