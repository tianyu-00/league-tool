import { useEffect, useState } from 'react'
import { DEFAULT_UI_SCALE } from '@shared/ui-scale.js'
import Sidebar from '@/components/Sidebar.jsx'
import TitleBar from '@/components/TitleBar.jsx'
import { useClientState, useSettings } from '@/lib/hooks.js'
import HomePage from '@/pages/HomePage.jsx'
import MatchHistoryPage from '@/pages/MatchHistoryPage.jsx'
import SettingsPage from '@/pages/SettingsPage.jsx'

export default function App() {
  const [page, setPage] = useState('home')
  // Whose match history to show: null = the logged-in player. `key` remounts the page so opening
  // a different player always starts fresh.
  const [history, setHistory] = useState({ puuid: /** @type {string | null} */ (null), key: 0 })

  /** @param {string} [puuid] */
  function openHistory(puuid) {
    setHistory((h) => ({ puuid: puuid ?? null, key: h.key + 1 }))
    setPage('history')
  }

  /** @param {string} id */
  function navigate(id) {
    if (id === 'history') openHistory()
    else setPage(id)
  }
  const { status, summoner, phase, ranked } = useClientState()
  const { settings, update } = useSettings()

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

  return (
    <div className="flex h-screen flex-col bg-canvas text-fg">
      <TitleBar collapsed={collapsed} onToggle={() => update({ sidebarCollapsed: !collapsed })} />
      <div className="flex min-h-0 flex-1">
        <Sidebar page={page} onNavigate={navigate} collapsed={collapsed} status={status} />
        <main className="min-w-0 flex-1 overflow-y-auto">
          {page === 'home' && (
            <HomePage
              status={status}
              summoner={summoner}
              phase={phase}
              ranked={ranked}
              onOpenHistory={openHistory}
            />
          )}
          {page === 'history' && (
            <MatchHistoryPage
              key={history.key}
              status={status}
              loggedIn={!!summoner}
              initialPuuid={history.puuid}
            />
          )}
          {page === 'settings' && <SettingsPage settings={settings} onSave={update} />}
        </main>
      </div>
    </div>
  )
}
