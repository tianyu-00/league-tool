import { useEffect, useState } from 'react'
import { APP_NAME } from '@shared/app-info.js'

const STATUS_TEXT = {
  disconnected: 'League client not running',
  connecting: 'Connecting to League client…',
  connected: 'Connected to League client',
}

function useConnectionStatus() {
  const [status, setStatus] = useState('disconnected')
  useEffect(() => {
    let active = true
    // Subscribe before fetching so a change between the two is not missed.
    const unsubscribe = window.api.onConnectionStatusChange((next) => setStatus(next))
    window.api.getConnectionStatus().then((current) => {
      if (active) setStatus(current)
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])
  return status
}

export default function App() {
  const status = useConnectionStatus()
  return (
    <main className="flex h-screen flex-col items-center justify-center gap-2 bg-slate-900 text-slate-100">
      <h1 className="text-2xl font-semibold">{APP_NAME}</h1>
      <p className="text-sm text-slate-400" data-status={status}>
        {STATUS_TEXT[status] ?? status}
      </p>
    </main>
  )
}
