import { useCallback, useEffect, useState } from 'react'

/** @typedef {'disconnected' | 'connecting' | 'connected'} ConnectionStatus */

/**
 * @typedef {Object} Settings
 * @property {string | null} installDir
 * @property {string | null} regionOverride
 * @property {boolean} sidebarCollapsed
 * @property {number} uiScale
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

  const update = useCallback(async (/** @type {Partial<Settings>} */ patch) => {
    const result = await window.api.updateSettings(patch)
    if (result.ok) setSettings(result.settings)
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
 * For a `position: sticky` panel in a scroll container: the `top` that keeps it pinned at the top
 * when it fits, and when it is taller than the container, lets it scroll along with the page
 * until its bottom (plus `bottomRem` of space) is in view, then pins it there. Recomputed when
 * the panel or the container changes size.
 *
 * @param {HTMLElement | null} panel  the sticky panel (from a callback ref, so a panel that
 *   mounts later is picked up)
 * @param {number} bottomRem  space to keep below the panel once pinned
 */
export function useStickyTop(panel, bottomRem) {
  useEffect(() => {
    // The nearest scrolling ancestor (the app's main area).
    let container = panel?.parentElement
    while (container && !/(auto|scroll)/.test(getComputedStyle(container).overflowY)) {
      container = container.parentElement
    }
    if (!panel || !container) return
    const scroller = container
    const update = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
      const top = Math.min(0, scroller.clientHeight - panel.offsetHeight - bottomRem * rem)
      panel.style.top = `${top}px`
    }
    const observer = new ResizeObserver(update)
    observer.observe(panel)
    observer.observe(scroller)
    return () => observer.disconnect()
  }, [panel, bottomRem])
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
