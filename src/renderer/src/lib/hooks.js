import { useCallback, useEffect, useRef, useState } from 'react'
import { appendEntries } from './log.js'

/** @typedef {'disconnected' | 'connecting' | 'connected'} ConnectionStatus */

/**
 * @typedef {Object} Settings
 * @property {string | null} installDir
 * @property {string | null} regionOverride
 * @property {boolean} sidebarCollapsed
 * @property {number} uiScale
 * @property {boolean} mayhemAutoSpells
 * @property {boolean} mayhemAutoItems
 * @property {boolean} itemSetDiversify
 * @property {boolean} mayhemChatNote
 * @property {boolean} postGameAutoOpen
 * @property {boolean} checkUpdatesOnStart
 * @property {'opgg' | 'arammayhem'} championInfoSource
 * @property {'opgg' | 'arammayhem'} buildSource
 * @property {boolean} opggCombos
 * @property {boolean} debugMode
 * @property {number} togetherThreshold
 * @property {boolean} autoAcceptMatch
 * @property {number} autoAcceptDelay
 * @property {boolean} autoHonor
 * @property {'COOL' | 'SHOTCALLER' | 'HEART'} autoHonorType
 * @property {number} autoHonorDelay
 * @property {boolean} autoPlayAgain
 * @property {number} autoPlayAgainDelay
 * @property {boolean} autoStartMatch
 * @property {number} autoStartDelay
 * @property {boolean} autoRunes
 * @property {boolean} champSelectAutoOpen
 * @property {boolean} augmentRecognition
 * @property {boolean} itemAdvice
 * @property {string} aiApiKey
 * @property {string} aiModel
 * @property {'hold' | 'press'} adviceMode
 * @property {boolean} adviceAtStart
 * @property {string} adviceKey
 * @property {'keep' | 'D' | 'F'} flashKey
 */

/**
 * @typedef {Object} ClientState
 * @property {ConnectionStatus} status
 * @property {{ gameName: string, tagLine: string, puuid: string, summonerLevel: number,
 *   profileIconId: number } | null} summoner
 * @property {string | null} phase
 */

/** @returns {ClientState} */
export function useClientState() {
  const [state, setState] = useState(
    /** @type {ClientState} */ ({ status: 'disconnected', summoner: null, phase: null }),
  )
  useEffect(() => {
    let active = true
    let pushed = false
    // Subscribe before fetching so a change between the two is not missed; a push that arrives
    // before the fetch resolves is newer, so the fetch result must not overwrite it.
    const unsubscribe = window.api.onClientStateChange((next) => {
      pushed = true
      setState(next)
    })
    window.api.getClientState().then((current) => {
      if (active && !pushed) setState(current)
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])
  return state
}

/**
 * Settings from main. `settings` is null until loaded. `update` returns the IPC result so forms
 * can show validation issues.
 */
export function useSettings() {
  const [settings, setSettings] = useState(/** @type {Settings | null} */ (null))

  useEffect(() => {
    let active = true
    window.api.getSettings().then((loaded) => {
      if (active) setSettings(loaded)
    })
    return () => {
      active = false
    }
  }, [])

  // The change shows at once and main's answer confirms it (or, if it is refused, undoes it), so a
  // switch does not wait for the round trip. Only the latest answer is applied, so two quick
  // changes do not undo each other.
  const latest = useRef(0)
  const update = useCallback(async (/** @type {Partial<Settings>} */ patch) => {
    const mine = ++latest.current
    /** @type {Settings | null} */
    let before = null
    setSettings((now) => {
      before = now
      return now ? { ...now, ...patch } : now
    })
    const result = await window.api.updateSettings(patch)
    if (mine === latest.current) setSettings(result.ok ? result.settings : before)
    return result
  }, [])

  return { settings, update }
}

/**
 * @typedef {Object} SgpStatus
 * @property {'unavailable' | 'checking' | 'ok' | 'error'} state
 * @property {string | null} region  Platform id, e.g. `EUW1`.
 * @property {string | null} error  Plain-language reason when state is `error`.
 */

/** Remote data (SGP) status, kept current by main; `check` asks main to check again. */
export function useSgpStatus() {
  const [status, setStatus] = useState(
    /** @type {SgpStatus} */ ({ state: 'unavailable', region: null, error: null }),
  )
  useEffect(() => {
    let active = true
    let pushed = false
    const unsubscribe = window.api.onSgpStatusChange((next) => {
      pushed = true
      setStatus(next)
    })
    window.api.getSgpStatus().then((current) => {
      if (active && !pushed) setStatus(current)
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])
  const check = useCallback(() => window.api.checkSgp(), [])
  return { status, check }
}

/** @type {Map<string, Promise<Record<number, string>>>} */
const namesCache = new Map()

/**
 * Names in the client's language for one kind of game data (champion, item, summoner-spell,
 * rune, rune-style, augment, queue). Fetched once per app session and shared between components;
 * an empty result is not kept, so it is fetched again next time (e.g. client was closed).
 *
 * @param {string} kind
 * @returns {Record<number, string>}
 */
export function useGameNames(kind) {
  const [names, setNames] = useState(/** @type {Record<number, string>} */ ({}))
  useEffect(() => {
    let active = true
    let pending = namesCache.get(kind)
    if (!pending) {
      pending = window.api.getGameNames(kind)
      namesCache.set(kind, pending)
    }
    pending.then((result) => {
      if (Object.keys(result).length === 0) namesCache.delete(kind)
      if (active) setNames(result)
    })
    return () => {
      active = false
    }
  }, [kind])
  return names
}

/**
 * For a `position: sticky` panel in a scroll container. When the panel fits, it stays pinned at
 * the top. When it is taller than the container, it moves with the page in the scroll direction
 * until one end shows, then stays: scrolling down until its bottom (plus `bottomRem` of space)
 * is in view, scrolling up until its top is. This works by moving the sticky `top` between those
 * two limits by however far the page scrolled.
 *
 * Returns a callback ref for the panel (so a panel that mounts later is picked up).
 *
 * @param {number} bottomRem  space to keep below the panel when its bottom is pinned
 */
export function useStickyTop(bottomRem) {
  return useCallback(
    (/** @type {HTMLElement | null} */ panel) => {
      // The nearest scrolling ancestor (the app's main area).
      let container = panel?.parentElement
      while (container && !/(auto|scroll)/.test(getComputedStyle(container).overflowY)) {
        container = container.parentElement
      }
      if (!panel || !container) return
      const scroller = container
      let top = 0
      let lastScroll = scroller.scrollTop

      /** Most negative `top`: the panel's bottom (plus the space) at the container's bottom. */
      const lowest = () => {
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
        return Math.min(0, scroller.clientHeight - panel.offsetHeight - bottomRem * rem)
      }
      const apply = (/** @type {number} */ next) => {
        top = Math.max(lowest(), Math.min(0, next))
        panel.style.top = `${top}px`
      }
      // Every tab shares one scroll container, so this panel can be hidden while it scrolls.
      let visible = panel.offsetParent !== null
      const onScroll = () => {
        const delta = scroller.scrollTop - lastScroll
        lastScroll = scroller.scrollTop
        const shown = panel.offsetParent !== null
        // The first scroll after the tab shows again is the container restoring this tab's
        // position, not the reader scrolling: the panel stays where it was.
        const resumed = shown && !visible
        visible = shown
        if (shown && !resumed) apply(top - delta)
      }
      // Size changes (window, contents) only re-clamp. The scroll baseline is not touched, or a
      // resize between a scroll and its event would swallow that scroll.
      const onResize = () => {
        const shown = panel.offsetParent !== null
        if (shown && !visible) lastScroll = scroller.scrollTop
        visible = shown
        if (shown) apply(top)
      }

      apply(lowest())
      scroller.addEventListener('scroll', onScroll, { passive: true })
      const observer = new ResizeObserver(onResize)
      observer.observe(panel)
      observer.observe(scroller)
      // React 19 runs this when the panel unmounts or the ref changes.
      return () => {
        scroller.removeEventListener('scroll', onScroll)
        observer.disconnect()
      }
    },
    [bottomRem],
  )
}

/** @type {Promise<Record<number, 'silver' | 'gold' | 'prismatic'>> | null} */
let raritiesCache = null

/**
 * Each augment's rarity (silver, gold, prismatic). Fetched once per app session like the names;
 * an empty result is fetched again next time.
 *
 * @returns {Record<number, 'silver' | 'gold' | 'prismatic'>}
 */
export function useAugmentRarities() {
  const [rarities, setRarities] = useState(
    /** @type {Record<number, 'silver' | 'gold' | 'prismatic'>} */ ({}),
  )
  useEffect(() => {
    let active = true
    raritiesCache ??= window.api.getAugmentRarities()
    raritiesCache.then((result) => {
      if (Object.keys(result).length === 0) raritiesCache = null
      if (active) setRarities(result)
    })
    return () => {
      active = false
    }
  }, [])
  return rarities
}

/**
 * @typedef {Object} ChampSelectState
 * @property {boolean} active  In a champion select.
 * @property {number | null} queueId
 * @property {boolean} mayhem  An ARAM: Mayhem champion select.
 * @property {boolean} arena  An Arena champion select.
 * @property {boolean} benchEnabled  The mode has a bench (ARAM, ARAM: Mayhem).
 * @property {number[]} bench  The champions on the bench now.
 * @property {boolean} pickPending  A champion is to be chosen from the few on offer.
 * @property {number[]} choices  The champions on offer while `pickPending`.
 * @property {number | null} championId  The player's champion right now; null before one is
 *   assigned.
 * @property {string | null} phase
 * @property {import('../../../main/services/champ-select-service.js').ChampSelectPlayer[]} players
 */

/** The champion select the player is in, kept current from main's pushes. */
export function useChampSelect() {
  const [state, setState] = useState(
    /** @type {ChampSelectState} */ ({
      active: false,
      queueId: null,
      mayhem: false,
      arena: false,
      championId: null,
      phase: null,
      benchEnabled: false,
      bench: [],
      pickPending: false,
      choices: [],
      players: [],
    }),
  )
  useEffect(() => {
    let active = true
    let pushed = false
    // As useClientState: a push that arrives before the first read resolves is newer.
    const unsubscribe = window.api.onChampSelectChange((next) => {
      pushed = true
      setState(next)
    })
    window.api.getChampSelectState().then((current) => {
      if (active && !pushed) setState(current)
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])
  return state
}

/**
 * @typedef {Object} MatchRoster
 * @property {'none' | 'champ-select' | 'game' | 'after'} source
 * @property {number | null} queueId
 * @property {import('../../../main/services/post-game-service.js').RosterPlayer[]} players
 */

/** The ten players of the current match, kept current from main's pushes. */
export function useMatchRoster() {
  const [roster, setRoster] = useState(
    /** @type {MatchRoster} */ ({ source: 'none', queueId: null, players: [] }),
  )
  useEffect(() => {
    let active = true
    let pushed = false
    const unsubscribe = window.api.onMatchRosterChange((next) => {
      pushed = true
      setRoster(next)
    })
    window.api.getMatchRoster().then((current) => {
      if (active && !pushed) setRoster(current)
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])
  return roster
}

/** @typedef {{ ok: boolean, ranked: any, games: import('@/components/GameRow.types.js').Game[] | null }} PlayerProfile */

const PROFILE_TTL_MS = 5 * 60_000
/** @type {Map<string, { at: number, promise: Promise<PlayerProfile> }>} */
const profileCache = new Map()

/**
 * A player's rank and last 20 games, one request each through main (which caches and rate limits
 * them). Kept for a few minutes, so reopening the page or a swap does not ask again; a failure is
 * not kept. `fresh` asks again (and skips main's cache), e.g. after a game.
 *
 * @param {string} puuid
 * @param {boolean} [fresh]
 * @returns {Promise<PlayerProfile>}
 */
function loadProfile(puuid, fresh = false) {
  const cached = profileCache.get(puuid)
  if (!fresh && cached && Date.now() - cached.at < PROFILE_TTL_MS) return cached.promise
  const promise = Promise.all([
    window.api.getPlayerRanked(puuid),
    window.api.getMatchHistory({ puuid, start: 0, count: 20, ...(fresh && { fresh: true }) }),
  ]).then(([ranked, history]) => ({
    ok: ranked.ok || history.ok,
    ranked: ranked.ok ? ranked.ranked : null,
    games: history.ok ? history.games : null,
  }))
  profileCache.set(puuid, { at: Date.now(), promise })
  promise.then((profile) => {
    if (!profile.ok && profileCache.get(puuid)?.promise === promise) profileCache.delete(puuid)
  })
  return promise
}

/**
 * Ranks and recent games of the given players, by puuid, as they arrive (a player not in the
 * result is still loading). `reload` asks for all of them again, skipping the caches.
 *
 * @param {string[]} puuids
 * @returns {{ profiles: Record<string, PlayerProfile>, reload: () => void }}
 */
export function usePlayerProfiles(puuids) {
  // In a fixed order, so the same players in another order do not load everyone again.
  const key = [...puuids].sort().join(',')
  const [profiles, setProfiles] = useState(/** @type {Record<string, PlayerProfile>} */ ({}))
  const [round, setRound] = useState(0)
  // Only the round a reload just started asks fresh; a change of players later does not.
  const askedRound = useRef(0)
  useEffect(() => {
    let active = true
    const fresh = round !== askedRound.current
    askedRound.current = round
    for (const puuid of key ? key.split(',') : []) {
      loadProfile(puuid, fresh).then((profile) => {
        if (active) setProfiles((previous) => ({ ...previous, [puuid]: profile }))
      })
    }
    return () => {
      active = false
    }
  }, [key, round])
  return { profiles, reload: useCallback(() => setRound((n) => n + 1), []) }
}

/**
 * @typedef {Object} PostGameState
 * @property {'none' | 'loading' | 'ready' | 'failed'} status
 * @property {any} summary  The last finished game (see `post-game-service.js`), or null.
 * @property {number} seq  Rises with every new game.
 * @property {boolean} loaded  The first answer from main has arrived.
 */

/** The last finished game, kept current from main's pushes. */
export function usePostGame() {
  const [state, setState] = useState(
    /** @type {PostGameState} */ ({ status: 'none', summary: null, seq: 0, loaded: false }),
  )
  useEffect(() => {
    let active = true
    let pushed = false
    const unsubscribe = window.api.onPostGameChange((next) => {
      pushed = true
      setState({ ...next, loaded: true })
    })
    window.api.getPostGameState().then((current) => {
      if (active && !pushed) setState({ ...current, loaded: true })
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])
  return state
}

/**
 * One champion's ARAM: Mayhem data (main caches it for hours). `loading` is true until the answer
 * for this champion arrives; `data` is the IPC result (`{ ok: true, ... }` or `{ ok: false,
 * error }`), null while loading or without a champion. `reload` asks again.
 *
 * @param {number | null} championId
 * @param {'opgg' | 'arammayhem'} [source]  Which site's data; the player's setting when not given.
 * @param {boolean} [withCombos]  The "combos with OP.GG" setting, so data is loaded again when it
 *   changes.
 */
export function useMayhemChampion(championId, source, withCombos = false, buildSource = undefined) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(
    /** @type {{ championId: number, attempt: number, source?: string, buildSource?: string, withCombos: boolean, value: any } | null} */ (
      null
    ),
  )
  useEffect(() => {
    if (!championId) return
    let active = true
    window.api.getMayhemChampion(championId, source).then((value) => {
      if (active) setResult({ championId, attempt, source, buildSource, withCombos, value })
    })
    return () => {
      active = false
    }
  }, [championId, attempt, source, withCombos, buildSource])
  const loading =
    !!championId &&
    !(
      result?.championId === championId &&
      result.attempt === attempt &&
      result.source === source &&
      result.buildSource === buildSource &&
      result.withCombos === withCombos
    )
  return {
    loading,
    data: championId && !loading ? (result?.value ?? null) : null,
    reload: useCallback(() => setAttempt((n) => n + 1), []),
  }
}

/**
 * One champion in Arena (main caches it for hours): `data` is the IPC result (`{ ok: true,
 * ...ArenaChampion }` or `{ ok: false, error }`), null while loading or without a champion.
 *
 * @param {number | null} championId  Null: nothing is loaded.
 */
export function useArenaChampion(championId) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(/** @type {{ key: string, value: any } | null} */ (null))
  const key = championId ? `${attempt}|${championId}` : ''
  useEffect(() => {
    if (!key || !championId) return
    let active = true
    window.api.getArenaChampion(championId).then((value) => {
      if (active) setResult({ key, value })
    })
    return () => {
      active = false
    }
  }, [key, championId])
  const loading = key !== '' && result?.key !== key
  return {
    loading,
    data: key !== '' && !loading ? (result?.value ?? null) : null,
    reload: useCallback(() => setAttempt((n) => n + 1), []),
  }
}

/**
 * The Arena tier list (best first); null until loaded (or while not `enabled`), empty when it could
 * not be loaded.
 *
 * @param {boolean} enabled  Loaded the first time this is true.
 */
export function useArenaTiers(enabled) {
  const [tiers, setTiers] = useState(
    /** @type {{ championId: number, tier: number, rank: number }[] | null} */ (null),
  )
  useEffect(() => {
    if (!enabled) return
    let active = true
    window.api.getArenaTiers().then((result) => {
      if (active) setTiers(result.ok ? result.tiers : [])
    })
    return () => {
      active = false
    }
  }, [enabled])
  return tiers
}

/**
 * One champion's build in a mode (ARAM, Summoner's Rift for a role, URF), with its runes. `data` is
 * the IPC result (`{ ok: true, build, position, positions, ... }` or `{ ok: false, error }`); null
 * while loading or without a champion. `reload` asks again.
 *
 * @param {number | null} championId
 * @param {'aram' | 'rift' | 'urf' | null} mode  Null: nothing is loaded.
 * @param {string | null} position  Summoner's Rift only; null = the champion's most played role.
 */
export function useChampionBuild(championId, mode, position) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(/** @type {{ key: string, value: any } | null} */ (null))
  const key = championId && mode ? `${attempt}|${championId}|${mode}|${position ?? ''}` : ''
  useEffect(() => {
    if (!key || !championId || !mode) return
    let active = true
    window.api.getChampionBuild({ championId, mode, position }).then((value) => {
      if (active) setResult({ key, value })
    })
    return () => {
      active = false
    }
  }, [key, championId, mode, position])
  const loading = key !== '' && result?.key !== key
  return {
    loading,
    data: key !== '' && !loading ? (result?.value ?? null) : null,
    reload: useCallback(() => setAttempt((n) => n + 1), []),
  }
}

/**
 * The Mayhem champion tier list: `{ championId, tier, rank }[]`, best first; null while loading,
 * and empty when it could not be loaded.
 *
 * @param {'opgg' | 'arammayhem'} [source]
 */
export function useMayhemTiers(source) {
  const [loaded, setLoaded] = useState(
    /** @type {{ source: string | undefined, tiers: { championId: number, tier: number, rank: number }[] } | null} */ (
      null
    ),
  )
  useEffect(() => {
    let active = true
    window.api.getMayhemTiers(source).then((result) => {
      if (active) setLoaded({ source, tiers: result.ok ? result.tiers : [] })
    })
    return () => {
      active = false
    }
  }, [source])
  // The list of another source is not shown while this one loads.
  return loaded && loaded.source === source ? loaded.tiers : null
}

/** App version from package.json (via main); null until loaded. */
export function useAppVersion() {
  const [version, setVersion] = useState(/** @type {string | null} */ (null))
  useEffect(() => {
    let active = true
    window.api.getAppInfo().then((info) => {
      if (active) setVersion(info.version)
    })
    return () => {
      active = false
    }
  }, [])
  return version
}

/** @type {Promise<Record<number, string>> | null} */
let aliasesCache = null

/**
 * Each champion's English key by id (empty until loaded), for searching champions in any client
 * language.
 *
 * @returns {Record<number, string>}
 */
export function useChampionAliases() {
  const [aliases, setAliases] = useState(/** @type {Record<number, string>} */ ({}))
  useEffect(() => {
    let active = true
    aliasesCache ??= window.api.getChampionAliases()
    aliasesCache.then((result) => {
      if (Object.keys(result).length === 0) aliasesCache = null
      if (active) setAliases(result)
    })
    return () => {
      active = false
    }
  }, [])
  return aliases
}

/**
 * What the client holds for the player to claim (rewards to pick, missions, event rewards), loaded
 * when the page opens and again on `reload`.
 */
export function useRewards() {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(/** @type {{ attempt: number, value: any } | null} */ (null))
  useEffect(() => {
    let active = true
    window.api.listRewards().then((value) => {
      if (active) setResult({ attempt, value })
    })
    return () => {
      active = false
    }
  }, [attempt])
  const loading = result?.attempt !== attempt
  return {
    loading,
    /** The last answer, kept while the next one loads so the lists do not flash empty. */
    data: result?.value ?? null,
    reload: useCallback(() => setAttempt((n) => n + 1), []),
  }
}

/**
 * @typedef {Object} UpdateInfo
 * @property {'idle' | 'checking' | 'ready' | 'failed'} status
 * @property {string} current
 * @property {{ version: string, url: string, name: string | null, publishedAt: string | null } | null} latest
 * @property {boolean} available  A newer version than the running one exists.
 * @property {boolean} none  The repository has no release to read.
 * @property {number | null} checkedAt
 * @property {string | null} error
 * @property {boolean} canInstall  This copy can download and install the update itself.
 * @property {{ status: 'idle' | 'downloading' | 'ready' | 'failed', percent: number, error: string | null }} install
 */

/**
 * What the update check knows, kept current, and a function that asks GitHub again.
 */
export function useUpdate() {
  const [state, setState] = useState(
    /** @type {UpdateInfo} */ ({
      status: 'idle',
      current: '',
      latest: null,
      available: false,
      none: false,
      checkedAt: null,
      error: null,
      canInstall: false,
      install: { status: 'idle', percent: 0, error: null },
    }),
  )
  useEffect(() => {
    let active = true
    let pushed = false
    const unsubscribe = window.api.onUpdateChange((next) => {
      pushed = true
      setState(next)
    })
    window.api.getUpdateState().then((current) => {
      if (active && !pushed) setState(current)
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])
  const check = useCallback(() => window.api.checkForUpdates(), [])
  const download = useCallback(() => window.api.downloadUpdate(), [])
  const install = useCallback(() => window.api.installUpdate(), [])
  return { state, check, download, install }
}

/**
 * The debug log's entries of this run (the last 3000), kept current as they arrive in batches, and a
 * function that empties the list. Empty while debug mode is off.
 */
export function useDebugLog() {
  const [entries, setEntries] = useState(/** @type {import('./log.js').LogEntry[]} */ ([]))
  useEffect(() => {
    let active = true
    // Entries that arrive before the first read resolves are newer than it: the read goes first
    // in the list, then they follow (an entry has a rising id, so a repeat is dropped).
    const early = /** @type {import('./log.js').LogEntry[][]} */ ([])
    let loaded = false
    const offEntries = window.api.onLogEntries((batch) => {
      if (!active) return
      if (!loaded) early.push(batch)
      else setEntries((current) => appendEntries(current, batch))
    })
    const offCleared = window.api.onLogCleared(() => {
      early.length = 0
      setEntries([])
    })
    window.api.getLogEntries().then((first) => {
      if (!active) return
      loaded = true
      const lastId = first.at(-1)?.id ?? 0
      const rest = early.flat().filter((entry) => entry.id > lastId)
      setEntries(appendEntries(first, rest))
    })
    return () => {
      active = false
      offEntries()
      offCleared()
    }
  }, [])
  const clear = useCallback(() => window.api.clearLog(), [])
  return { entries, clear }
}
