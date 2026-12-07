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
 *   champion select, the running game, or the finished game's numbers (only for a game seen only
 *   afterwards).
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
 * @returns {{ queueId: number | null, mine: GameEntry[], theirs: GameEntry[], others: number[] } | null}
 *   Null when the session has no teams or the player is in neither. `others` are the champions the
 *   session lists a pick for but leaves off both teams (it sometimes leaves one player of each
 *   team off); which team they are on is not told.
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
  const listed = new Set([...one, ...two].map((p) => p.puuid))
  const picks = Array.isArray(data?.playerChampionSelections) ? data.playerChampionSelections : []
  const others = picks
    .filter(
      (p) =>
        typeof p?.puuid === 'string' &&
        p.puuid !== '' &&
        !listed.has(p.puuid) &&
        Number.isInteger(p?.championId) &&
        p.championId > 0,
    )
    .map((p) => p.championId)
  return {
    queueId: Number.isInteger(queue) && queue > 0 ? queue : null,
    mine: inOne ? one : two,
    theirs: inOne ? two : one,
    others,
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
  // A teammate the champion select named stays on the list when the session leaves them off.
  const listed = new Set([...teams.mine, ...teams.theirs].map((e) => e.puuid))
  for (const p of previous) {
    if (p.team === 'mine' && p.puuid && !listed.has(p.puuid) && !used.has(p)) mine.push(p)
  }
  // Keep the order the champion select had.
  const order = (/** @type {RosterPlayer} */ p) => {
    const i = previous.findIndex((q) => q.team === 'mine' && q.puuid && q.puuid === p.puuid)
    return i === -1 ? Infinity : i
  }
  mine.sort((a, b) => order(a) - order(b))
  // The other team: the session names nobody, so a player the game already named stays named (the
  // session is read again when the client goes through Reconnect at the end of a game, when the
  // game no longer answers). Found by champion, and only when that is one player.
  const theirs = teams.theirs.map((entry) => {
    const sameChampion = previous.filter(
      (p) => p.team === 'theirs' && entry.championId !== null && p.championId === entry.championId,
    )
    if (sameChampion.length === 1 && sameChampion[0].kind === 'player' && !entry.bot) {
      return sameChampion[0]
    }
    return /** @type {RosterPlayer} */ ({
      team: 'theirs',
      kind: entry.bot ? 'bot' : 'hidden',
      isMe: false,
      championId: entry.championId,
      position: null,
      puuid: null,
      gameName: null,
      tagLine: null,
    })
  })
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
 * Follows the match: the champion select fills the roster, the game updates it, and the finished
 * game leaves it as it is (it only fills an empty roster, for a game the app saw only afterwards).
 * The next champion select starts it over. The list is only in memory. Players the client does not name stay unnamed, whichever source they come from.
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
 *   debug?: (message: string, data?: unknown) => void,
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
  debug = () => {},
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
    // The match already on the page stays as it is: the finished game belongs to the Post-game
    // page. Its list only fills the page when there was no match (the app started after the game).
    if (state.source !== 'none') return
    const { summary } = pg
    if (summary.players.length === 0) return
    const queueId =
      Number.isInteger(Number(summary.queueType)) && Number(summary.queueType) > 0
        ? Number(summary.queueType)
        : (MODE_QUEUE[summary.mode] ?? null)
    set({ source: 'after', queueId, players: summary.players })
  }

  // The game: read the session once per time the client enters a game phase (a reconnect too).
  /** @type {string | null} */
  let readPhase = null
  // Champions the session gave a pick for but no team (see `parseGameTeams`).
  /** @type {number[]} */
  let unplaced = []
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
      const players = gamePlayers(state.players, teams, summoner)
      unplaced = teams.others.filter((id) => !players.some((p) => p.championId === id))
      debug('Match roster: the game session', {
        mine: players.filter((p) => p.team === 'mine').length,
        theirs: players.filter((p) => p.team === 'theirs').length,
        unplaced: unplaced.length,
      })
      set({ source: 'game', queueId: teams.queueId ?? state.queueId, players })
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
    /** @type {any[]} */
    let raw = []
    for (let attempt = 0; attempt < LIVE_ATTEMPTS; attempt++) {
      if (!stillHere()) return
      try {
        const answer = await live.get(PLAYERLIST_URI)
        raw = Array.isArray(answer) ? answer : []
        entries = parseLivePlayers(answer)
        break
      } catch {
        await wait(LIVE_RETRY_MS)
      }
    }
    debug('Match roster: the game list', { players: raw.length, named: entries.length })
    if (raw.length === 0 || !stillHere()) return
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
    const championOf = (/** @type {any} */ p) =>
      idByKey.get(
        keyOf(String(p?.rawChampionName ?? '').replace('game_character_displayname_', '')),
      ) || idByName.get(String(p?.championName ?? ''))
    // The players the session left off both teams: the game tells their side (it names the teams
    // ORDER and CHAOS; yours is the side you are on).
    const mySide = raw.find(
      (p) => me && p?.riotIdGameName === me.gameName && p?.riotIdTagLine === me.tagLine,
    )?.team
    if (mySide && unplaced.length > 0) {
      const added = /** @type {RosterPlayer[]} */ ([])
      for (const id of unplaced) {
        const found = raw.find((p) => championOf(p) === id)
        if (!found || state.players.some((p) => p.championId === id)) continue
        added.push({
          team: found.team === mySide ? 'mine' : 'theirs',
          kind: found.isBot === true ? 'bot' : 'hidden',
          isMe: false,
          championId: id,
          position: null,
          puuid: null,
          gameName: null,
          tagLine: null,
        })
      }
      unplaced = []
      if (added.length > 0) set({ ...state, players: [...state.players, ...added] })
      debug('Match roster: players the session left off', { added: added.length })
    }
    for (const entry of entries) {
      if (me && entry.gameName === me.gameName && entry.tagLine === me.tagLine) continue
      const championId = idByKey.get(keyOf(entry.rawChampion)) || idByName.get(entry.championName)
      if (!championId || !stillHere()) {
        debug('Match roster: a named player whose champion is not known', {
          champion: entry.championName,
        })
        continue
      }
      // The player with this champion who is still unnamed: exactly one, or it is not guessed.
      const open = state.players.filter((p) => p.kind === 'hidden' && p.championId === championId)
      if (open.length !== 1) {
        debug('Match roster: no single unnamed player with this champion', {
          champion: entry.championName,
          candidates: open.length,
        })
        continue
      }
      let found
      try {
        found = await findPlayer(`${entry.gameName}#${entry.tagLine}`)
      } catch (error) {
        debug('Match roster: the player could not be looked up', {
          champion: entry.championName,
          error: /** @type {Error} */ (error)?.message ?? String(error),
        })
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
