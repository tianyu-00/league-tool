/**
 * Player tabs for the Home page (the match history). The first tab is always the logged-in player ("self")
 * and cannot be closed; every other tab is one player, identified by puuid.
 *
 * @typedef {{ gameName: string, tagLine: string, profileIconId: number }} TabPlayer
 * @typedef {{ id: string, puuid: string | null, player: TabPlayer | null }} Tab
 * @typedef {{ tabs: Tab[], active: string }} TabsState
 * @typedef {{ type: 'open', puuid: string | null, ownPuuid: string | null }
 *   | { type: 'select', id: string }
 *   | { type: 'close', id: string }
 *   | { type: 'loaded', id: string, player: TabPlayer }
 *   | { type: 'reset' }} TabsAction
 */

export const SELF = 'self'
export const MAX_TABS = 10

/** @returns {TabsState} */
export function initialTabs() {
  return { tabs: [{ id: SELF, puuid: null, player: null }], active: SELF }
}

/**
 * @param {TabsState} state
 * @param {TabsAction} action
 * @returns {TabsState}
 */
export function tabsReducer(state, action) {
  switch (action.type) {
    case 'open': {
      // Yourself (or no player) is always the first tab.
      if (!action.puuid || action.puuid === action.ownPuuid) return { ...state, active: SELF }
      const existing = state.tabs.find((t) => t.puuid === action.puuid)
      if (existing) return { ...state, active: existing.id }

      let tabs = [...state.tabs, { id: action.puuid, puuid: action.puuid, player: null }]
      // Over the limit: close the oldest tab that is neither yours, the current one nor the new one.
      while (tabs.length > MAX_TABS) {
        const oldest = tabs.findIndex(
          (t) => t.id !== SELF && t.id !== state.active && t.id !== action.puuid,
        )
        if (oldest === -1) break
        tabs = tabs.filter((_, i) => i !== oldest)
      }
      return { tabs, active: action.puuid }
    }
    case 'select':
      return state.tabs.some((t) => t.id === action.id) ? { ...state, active: action.id } : state
    case 'close': {
      if (action.id === SELF) return state
      const index = state.tabs.findIndex((t) => t.id === action.id)
      if (index === -1) return state
      const tabs = state.tabs.filter((t) => t.id !== action.id)
      // Closing the open tab moves to its left neighbour (there is always at least "self").
      const active = state.active === action.id ? tabs[Math.max(0, index - 1)].id : state.active
      return { tabs, active }
    }
    case 'loaded':
      return {
        ...state,
        tabs: state.tabs.map((t) => (t.id === action.id ? { ...t, player: action.player } : t)),
      }
    case 'reset':
      return initialTabs()
    default:
      return state
  }
}
