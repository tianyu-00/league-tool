import { useCallback, useEffect, useState } from 'react'

/** @typedef {'disconnected' | 'connecting' | 'connected'} ConnectionStatus */

/**
 * @typedef {Object} Settings
 * @property {string | null} installDir
 * @property {string | null} regionOverride
 * @property {boolean} sidebarCollapsed
 */

/** @returns {ConnectionStatus} */
export function useConnectionStatus() {
  const [status, setStatus] = useState(/** @type {ConnectionStatus} */ ('disconnected'))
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
