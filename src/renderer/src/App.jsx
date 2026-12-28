import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { DEFAULT_UI_SCALE } from '@shared/ui-scale.js'
import AutomationMenu from '@/components/AutomationMenu.jsx'
import Sidebar from '@/components/Sidebar.jsx'
import TitleBar from '@/components/TitleBar.jsx'
import { ArrowUpIcon } from '@/components/icons.jsx'
import { useChampSelect, useClientState, usePostGame, useSettings, useUpdate } from '@/lib/hooks.js'
import { AUTOMATIONS } from '@/lib/automations.js'
import { gameStarted } from '@/lib/gameflow.js'
import { SELF, initialTabs, tabsReducer } from '@/lib/tabs.js'
import CurrentMatchPage from '@/pages/CurrentMatchPage.jsx'
import LogPage from '@/pages/LogPage.jsx'
import MatchHistoryPage from '@/pages/MatchHistoryPage.jsx'
import MayhemPage from '@/pages/MayhemPage.jsx'
import PostGamePage from '@/pages/PostGamePage.jsx'
import RewardsPage from '@/pages/RewardsPage.jsx'
import SettingsPage from '@/pages/SettingsPage.jsx'

/** @param {Record<string, any>} settings */
const automationKey = (settings) =>
  AUTOMATIONS.map((a) => (settings[a.key] ? 1 : 0)).join('') + (settings.debugMode ? 'd' : '')

export default function App() {
  const [page, setPage] = useState('history')
  // Champion info stays mounted once opened (hidden when not shown), so leaving the page does not
  // lose the champion, mode and role picked there. A champion select also starts it, so the page
  // has followed the player's champion even if it was not open during the pick.
  const [mayhemOpened, setMayhemOpened] = useState(false)
  const [tabState, dispatch] = useReducer(tabsReducer, undefined, initialTabs)
  const { status, summoner, phase, ranked } = useClientState()
  const champSelect = useChampSelect()
  if ((page === 'mayhem' || champSelect.active) && !mayhemOpened) setMayhemOpened(true)
  const { state: updateInfo } = useUpdate()
  const postGame = usePostGame()
  const { settings, update } = useSettings()
  // When the last save from the Settings page worked: the page shows "Saved" from it.
  const [savedAt, setSavedAt] = useState(0)
  const saveFromSettings = useCallback(
    async (/** @type {object} */ patch) => {
      const result = await update(patch)
      if (result.ok) setSavedAt(Date.now())
      return result
    },
    [update],
  )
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

  // Another account logged in: other players' tabs belong to the previous session. Logging out and
  // back in to the same account (or the client restarting) keeps them.
  const lastAccount = useRef(/** @type {string | null} */ (null))
  useEffect(() => {
    if (!ownPuuid) return
    if (lastAccount.current && lastAccount.current !== ownPuuid) dispatch({ type: 'reset' })
    lastAccount.current = ownPuuid
  }, [ownPuuid])

  // A champion select that starts while the app runs opens the Current match page, without taking
  // the window from the League client (you are picking a champion). One already running when the
  // window loaded does not (the first value only sets the mark).
  const wasInChampSelect = useRef(/** @type {boolean | null} */ (null))
  useEffect(() => {
    if (
      wasInChampSelect.current === false &&
      champSelect.active &&
      settings?.champSelectAutoOpen !== false
    ) {
      setPage('match')
    }
    wasInChampSelect.current = champSelect.active
  }, [champSelect.active, settings?.champSelectAutoOpen])

  // When the match itself starts, the Current match page comes up.
  const lastPhase = useRef(/** @type {string | null} */ (null))
  useEffect(() => {
    if (gameStarted(lastPhase.current, phase) && settings?.champSelectAutoOpen !== false) {
      setPage('match')
    }
    lastPhase.current = phase
  }, [phase, settings?.champSelectAutoOpen])

  // A game that ends while the app runs opens its summary. What was already there when the window
  // loaded does not (the first value only sets the mark).
  const seenGames = useRef(/** @type {number | null} */ (null))
  useEffect(() => {
    if (!postGame.loaded) return
    if (
      seenGames.current !== null &&
      postGame.seq > seenGames.current &&
      settings?.postGameAutoOpen !== false
    ) {
      setPage('postgame')
    }
    seenGames.current = postGame.seq
  }, [postGame.loaded, postGame.seq, settings?.postGameAutoOpen])

  // Each tab (and Settings) keeps its own scroll position in the shared scroll container.
  const main = useRef(/** @type {HTMLElement | null} */ (null))
  const scrolls = useRef(new Map())
  const view = page === 'history' ? tabState.active : page
  // "Back to top" shows once the view is scrolled about a screen down.
  const [scrolledDown, setScrolledDown] = useState(false)
  /** @param {HTMLElement} el */
  const checkScrolled = (el) => setScrolledDown(el.scrollTop > el.clientHeight * 0.8)
  useLayoutEffect(() => {
    if (!main.current) return
    main.current.scrollTop = scrolls.current.get(view) ?? 0
    checkScrolled(main.current)
  }, [view])
  function scrollToTop() {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    main.current?.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
  }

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
        actions={
          <>
            {/* While debug mode records, it says so wherever you are. */}
            {settings.debugMode && (
              <button
                type="button"
                onClick={() => navigate('log')}
                title="Debug mode is recording. Open the log."
                className="no-drag flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-warn/50 px-2 text-xs font-medium text-warn hover:bg-warn/10 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
              >
                <span className="size-1.5 animate-pulse rounded-full bg-warn" aria-hidden="true" />
                Debug
              </button>
            )}
            <AutomationMenu
              settings={settings}
              onChange={update}
              onOpenSettings={() => navigate('settings')}
            />
          </>
        }
      />
      <div className="flex min-h-0 flex-1">
        <Sidebar
          page={page}
          onNavigate={navigate}
          collapsed={collapsed}
          status={status}
          attention={{
            mayhem: champSelect.active && champSelect.mayhem,
            match: champSelect.active,
            settings: updateInfo.available,
          }}
        />
        <div className="relative min-w-0 flex-1">
          <main
            ref={main}
            onScroll={(e) => {
              scrolls.current.set(view, e.currentTarget.scrollTop)
              checkScrolled(e.currentTarget)
            }}
            className="h-full overflow-y-auto"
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
            {mayhemOpened && (
              <div hidden={page !== 'mayhem'}>
                <MayhemPage />
              </div>
            )}
            {page === 'match' && (
              <CurrentMatchPage
                onOpenPlayer={openPlayer}
                togetherThreshold={settings.togetherThreshold}
              />
            )}
            {page === 'postgame' && <PostGamePage onOpenPlayer={openPlayer} />}
            {page === 'rewards' && <RewardsPage />}
            {page === 'log' && (
              <LogPage
                debugMode={settings.debugMode}
                onDebugMode={(on) => update({ debugMode: on })}
              />
            )}
            {/* Keyed by the automations, so the page shows a switch that was turned in the title bar
                (turning one there drops edits not saved yet here). */}
            {page === 'settings' && (
              <SettingsPage
                key={automationKey(settings)}
                settings={settings}
                onSave={saveFromSettings}
                savedAt={savedAt}
              />
            )}
          </main>
          {scrolledDown && (
            <button
              type="button"
              onClick={scrollToTop}
              aria-label="Scroll to top"
              title="Scroll to top"
              className="absolute right-6 bottom-6 flex size-10 items-center justify-center rounded-full border border-line-strong bg-raised text-fg-soft shadow-lg hover:bg-surface hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            >
              <ArrowUpIcon className="size-5" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
