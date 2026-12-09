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
 * @property {'none' | 'champ-select' | 'game' | 'after' | 'sample'} source  Where the list came from last: the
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
// Passes with nothing new after which the scan ends: those players hide their names.
const QUIET_PASSES = 4
const IN_GAME_PHASES = new Set(['GameStart', 'InProgress', 'Reconnect'])

/**
 * The two teams of a running game, from the client's gameflow session: who is on each (by id) and
 * their champions. The session gives no names for anyone, so it adds nothing but champions, and
 * the ids are only used to tell which entry is whom (never to look anyone up).
 *
 * @param {any} session
 * @param {string} myPuuid
 * @returns {{ gameId: number | null, queueId: number | null, mine: GameEntry[], theirs: GameEntry[], others: number[] } | null}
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
  const gameId = data?.gameId
  return {
    gameId: Number.isInteger(gameId) && gameId > 0 ? gameId : null,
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
  // The game the page already followed (the id the client's session gives it).
  /** @type {number | null} */
  let handledGame = null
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
    handledGame = null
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
    set({ source: 'after', queueId: queueOf(summary), players: summary.players })
  }

  /** @param {import('./post-game-service.js').PostGameSummary} summary */
  function queueOf(summary) {
    return Number.isInteger(Number(summary.queueType)) && Number(summary.queueType) > 0
      ? Number(summary.queueType)
      : (MODE_QUEUE[summary.mode] ?? null)
  }

  // The game. When a game starts, the session is read once and the game's own player list is
  // scanned until every player is identified (or nothing more can be). Then the page stays as it is
  // until the next champion select: the end of the game (the client goes through Reconnect then),
  // a client restart or a reconnect do not touch it. A game seen from its middle is scanned the
  // same way, from nothing.
  let scanning = false
  // Champions the session gave a pick for but no team (see `parseGameTeams`).
  /** @type {number[]} */
  let unplaced = []
  async function fromGame() {
    const phase = clientState.get().phase
    if (!phase || !IN_GAME_PHASES.has(phase) || scanning) return
    const summoner = clientState.get().summoner
    if (!summoner) return
    scanning = true
    try {
      const teams = parseGameTeams(await lcu.get(SESSION_URI), summoner.puuid)
      // A game phase may have ended while the session was read.
      if (!teams || !IN_GAME_PHASES.has(clientState.get().phase ?? '')) return
      if (teams.gameId !== null && teams.gameId === handledGame) return
      handledGame = teams.gameId
      const players = gamePlayers(state.players, teams, summoner)
      unplaced = teams.others.filter((id) => !players.some((p) => p.championId === id))
      debug('Match roster: the game session', {
        mine: players.filter((p) => p.team === 'mine').length,
        theirs: players.filter((p) => p.team === 'theirs').length,
        unplaced: unplaced.length,
      })
      set({ source: 'game', queueId: teams.queueId ?? state.queueId, players })
      await scanNames()
    } catch {
      // the champion select's list stays
    } finally {
      scanning = false
    }
  }

  /**
   * Identifies the players from the game's own player list (Live Client Data), asking again every
   * few seconds while the game loads, until nobody is left to name, the list has stopped changing,
   * or the game is over. Each named entry is matched to the one unnamed player of its side with
   * that champion; an ambiguous or unresolvable one stays hidden.
   */
  async function scanNames() {
    const stillHere = () =>
      state.source === 'game' && IN_GAME_PHASES.has(clientState.get().phase ?? '')
    /** @type {Map<string, number | null>} */
    const idByKey = new Map()
    /** @type {Map<string, number | null>} */
    const idByName = new Map()
    const keyOf = (/** @type {string} */ text) => text.toLowerCase().replace(/[^a-z0-9]/g, '')
    let namesLoaded = false
    let quiet = 0
    for (let tick = 0; tick < LIVE_ATTEMPTS && stillHere(); tick++) {
      if (tick > 0) await wait(LIVE_RETRY_MS)
      /** @type {any[]} */
      let raw = []
      try {
        const answer = await live.get(PLAYERLIST_URI)
        raw = Array.isArray(answer) ? answer : []
      } catch {
        continue
      }
      if (raw.length === 0) continue
      if (!namesLoaded) {
        try {
          // The game gives the champion's English key (`rawChampionName`) and its name in the
          // game's language. Names can repeat in a language, so the key is tried first.
          const [aliases, names] = await Promise.all([championAliases(), championNames()])
          for (const { id, alias } of aliases) {
            idByKey.set(keyOf(alias), idByKey.has(keyOf(alias)) ? null : id)
          }
          for (const [id, name] of Object.entries(names)) {
            idByName.set(name, idByName.has(name) ? null : Number(id))
          }
          namesLoaded = true
        } catch {
          continue
        }
      }
      const entries = parseLivePlayers(raw)
      const me = clientState.get().summoner
      const championOf = (/** @type {any} */ p) =>
        idByKey.get(
          keyOf(String(p?.rawChampionName ?? '').replace('game_character_displayname_', '')),
        ) || idByName.get(String(p?.championName ?? ''))
      // The game names the sides ORDER and CHAOS; yours is the side you are on.
      const mySide = raw.find(
        (p) => me && p?.riotIdGameName === me.gameName && p?.riotIdTagLine === me.tagLine,
      )?.team
      const sideOf = (/** @type {string} */ team) =>
        mySide ? (team === mySide ? 'mine' : 'theirs') : null
      let changed = false

      // The players the session left off both teams: the game tells their side.
      if (mySide && unplaced.length > 0) {
        const added = /** @type {RosterPlayer[]} */ ([])
        for (const id of unplaced) {
          const found = raw.find((p) => championOf(p) === id)
          const team = found && sideOf(String(found.team ?? ''))
          if (!found || !team || state.players.some((p) => p.championId === id)) continue
          added.push({
            team,
            kind: found.isBot === true ? 'bot' : 'hidden',
            isMe: false,
            championId: id,
            position: null,
            puuid: null,
            gameName: null,
            tagLine: null,
          })
        }
        unplaced = unplaced.filter((id) => !added.some((p) => p.championId === id))
        if (added.length > 0) {
          set({ ...state, players: [...state.players, ...added] })
          changed = true
        }
        debug('Match roster: players the session left off', { added: added.length })
      }

      for (const entry of entries) {
        if (!stillHere()) return
        if (me && entry.gameName === me.gameName && entry.tagLine === me.tagLine) continue
        const championId = idByKey.get(keyOf(entry.rawChampion)) || idByName.get(entry.championName)
        if (!championId) continue
        const team = sideOf(entry.team)
        // Already named (from the champion select, or an earlier pass)?
        if (
          state.players.some(
            (p) =>
              p.kind === 'player' &&
              p.puuid &&
              p.gameName === entry.gameName &&
              p.tagLine === entry.tagLine,
          )
        )
          continue
        // The unnamed player of this side with this champion: exactly one, or it is not guessed.
        const open = state.players.filter(
          (p) =>
            p.kind === 'hidden' &&
            p.championId === championId &&
            (team === null || p.team === team),
        )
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
        if (!state.players.includes(target)) continue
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
        changed = true
      }

      const left = state.players.filter((p) => p.kind === 'hidden').length
      debug('Match roster: the game list', {
        players: raw.length,
        named: entries.length,
        hiddenLeft: left,
        changed,
      })
      if (left === 0 && unplaced.length === 0) return
      // A list that has stopped changing while some players name nobody: they hide their names.
      quiet = changed ? 0 : quiet + 1
      if (quiet >= QUIET_PASSES) return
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
     * Debug mode: shows a finished game's list as if it were the current match (until the next
     * real champion select writes the page).
     *
     * @param {import('./post-game-service.js').PostGameSummary} summary
     */
    loadSample(summary) {
      handledGame = null
      set({ source: 'sample', queueId: queueOf(summary), players: summary.players })
    },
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
