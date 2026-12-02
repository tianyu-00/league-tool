import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '@shared/ipc-channels.js'

/**
 * The only surface the renderer sees (`window.api`). Expose narrow,
 * purpose-specific functions; never expose ipcRenderer or Node APIs directly.
 */
const api = {
  getAppInfo: () => ipcRenderer.invoke(IPC.APP_GET_INFO),

  /** @returns {Promise<{ status: string, summoner: object | null, phase: string | null }>} */
  getClientState: () => ipcRenderer.invoke(IPC.CLIENT_STATE),

  /**
   * @param {(state: { status: string, summoner: object | null, phase: string | null }) => void} callback
   * @returns {() => void} unsubscribe
   */
  onClientStateChange(callback) {
    // Pass only the payload; the IPC event object must not reach the renderer.
    const listener = (_event, state) => callback(state)
    ipcRenderer.on(IPC.CLIENT_STATE_CHANGED, listener)
    return () => ipcRenderer.removeListener(IPC.CLIENT_STATE_CHANGED, listener)
  },

  /** @returns {Promise<{ installDir: string | null, regionOverride: string | null, sidebarCollapsed: boolean }>} */
  getSettings: () => ipcRenderer.invoke(IPC.SETTINGS_GET),

  /**
   * @param {object} patch  Validated in main; unknown keys or bad values are rejected.
   * @returns {Promise<{ ok: true, settings: object } | { ok: false, issues: string[] }>}
   */
  updateSettings: (patch) => ipcRenderer.invoke(IPC.SETTINGS_UPDATE, patch),
}

contextBridge.exposeInMainWorld('api', api)
