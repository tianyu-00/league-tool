import { useState } from 'react'
import Sidebar from '@/components/Sidebar.jsx'
import { useConnectionStatus, useSettings } from '@/lib/hooks.js'
import HomePage from '@/pages/HomePage.jsx'
import SettingsPage from '@/pages/SettingsPage.jsx'

export default function App() {
  const [page, setPage] = useState('home')
  const status = useConnectionStatus()
  const { settings, update } = useSettings()

  // Render nothing until settings load (a few ms) so the sidebar does not jump from expanded to
  // collapsed on startup.
  if (!settings) return <div className="h-screen bg-slate-950" />

  return (
    <div className="flex h-screen bg-slate-950 text-slate-100">
      <Sidebar
        page={page}
        onNavigate={setPage}
        collapsed={settings.sidebarCollapsed}
        onToggle={() => update({ sidebarCollapsed: !settings.sidebarCollapsed })}
        status={status}
      />
      <main className="min-w-0 flex-1 overflow-y-auto">
        {page === 'home' && <HomePage status={status} summoner={null} phase={null} />}
        {page === 'settings' && <SettingsPage settings={settings} onSave={update} />}
      </main>
    </div>
  )
}
