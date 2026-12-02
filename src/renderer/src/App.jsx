import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { DEFAULT_UI_SCALE } from '@shared/ui-scale.js'
import Sidebar from '@/components/Sidebar.jsx'
import TitleBar from '@/components/TitleBar.jsx'
import { useClientState, useSettings } from '@/lib/hooks.js'
import { SELF, initialTabs, tabsReducer } from '@/lib/tabs.js'
import MatchHistoryPage from '@/pages/MatchHistoryPage.jsx'
import SettingsPage from '@/pages/SettingsPage.jsx'

export default function App() {
  const [page, setPage] = useState('history')
  const [tabState, dispatch] = useReducer(tabsReducer, undefined, initialTabs)
  const { status, summoner, phase, ranked } = useClientState()
  const { settings, update } = useSettings()
  const ownPuuid = summoner?.puuid ?? null

  /** Open a player's history in their tab (null / yourself = your own tab). */
  const openPlayer = useCallback(
    (/** @type {string | null} */ puuid) => {
      dispatch({ type: 'open', puuid, ownPuuid })
      setPage('history')
    },
    [ownPuuid],
  )

  /** @param {string} id */
  function navigate(id) {
    if (id === 'history') dispatch({ type: 'select', id: SELF })
    setPage(id)
  }

  // Another account logged in: other players' tabs belong to the previous session.
  useEffect(() => {
    dispatch({ type: 'reset' })
  }, [ownPuuid])

  // Each tab (and Settings) keeps its own scroll position in the shared scroll container.
  const main = useRef(/** @type {HTMLElement | null} */ (null))
  const scrolls = useRef(new Map())
  const view = page === 'history' ? tabState.active : page
  useLayoutEffect(() => {
    if (main.current) main.current.scrollTop = scrolls.current.get(view) ?? 0
  }, [view])

  // Interface size: everything is sized in rem, so scaling the root font size scales the whole UI.
  const uiScale = settings?.uiScale ?? DEFAULT_UI_SCALE
  useEffect(() => {
    document.documentElement.style.fontSize = `${uiScale * 100}%`
  }, [uiScale])

  // Until settings load (a few ms) show only the bar, so the sidebar does not jump from expanded
  // to collapsed on startup and the window is draggable from the first frame.
  if (!settings) {
    return (
      <div className="flex h-screen flex-col bg-canvas">
        <TitleBar collapsed={false} onToggle={() => {}} />
      </div>
    )
  }

  const collapsed = settings.sidebarCollapsed
  const self = summoner && {
    gameName: summoner.gameName,
    tagLine: summoner.tagLine,
    profileIconId: summoner.profileIconId,
  }

  return (
    <div className="flex h-screen flex-col bg-canvas text-fg">
      <TitleBar
        collapsed={collapsed}
        onToggle={() => update({ sidebarCollapsed: !collapsed })}
        tabs={tabState.tabs}
        activeTab={page === 'history' ? tabState.active : null}
        self={self}
        onSelectTab={(id) => {
          dispatch({ type: 'select', id })
          setPage('history')
        }}
        onCloseTab={(id) => dispatch({ type: 'close', id })}
      />
      <div className="flex min-h-0 flex-1">
        <Sidebar page={page} onNavigate={navigate} collapsed={collapsed} status={status} />
        <main
          ref={main}
          onScroll={(e) => scrolls.current.set(view, e.currentTarget.scrollTop)}
          className="min-w-0 flex-1 overflow-y-auto"
        >
          {/* Every tab stays mounted (hidden when not shown) so it keeps its games and state. */}
          {tabState.tabs.map((tab) => (
            <div key={tab.id === SELF ? `self-${ownPuuid}` : tab.id} hidden={view !== tab.id}>
              <MatchHistoryPage
                status={status}
                loggedIn={!!summoner}
                initialPuuid={tab.puuid}
                ownPuuid={ownPuuid}
                ownRanked={ranked}
                phase={phase}
                onOpenPlayer={openPlayer}
                onPlayerLoaded={
                  tab.puuid
                    ? (player) => dispatch({ type: 'loaded', id: tab.id, player })
                    : undefined
                }
              />
            </div>
          ))}
          {page === 'settings' && <SettingsPage settings={settings} onSave={update} />}
        </main>
      </div>
    </div>
  )
}
