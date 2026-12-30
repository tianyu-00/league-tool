// Preload for the in-game overlay window: it can only read what the overlay shows.
//
// Self-contained on purpose: with two preload entries the bundler would move the shared channel
// names into a separate chunk, and a sandboxed preload cannot load other files. The names below
// must match `OVERLAY_STATE` and `OVERLAY_CHANGED` in `@shared/ipc-channels.js`; a test checks.
import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('overlayApi', {
  /** @returns {Promise<object>} */
  getState: () => ipcRenderer.invoke('overlay:state'),
  /**
   * @param {(state: object) => void} callback
   * @returns {() => void} unsubscribe
   */
  onChange(callback) {
    const listener = (_event, state) => callback(state)
    ipcRenderer.on('overlay:changed', listener)
    return () => ipcRenderer.removeListener('overlay:changed', listener)
  },
  /** @returns {Promise<object>} The item advice showing now. */
  getAdvice: () => ipcRenderer.invoke('advice:state'),
  /**
   * @param {(state: object) => void} callback
   * @returns {() => void} unsubscribe
   */
  onAdviceChange(callback) {
    const listener = (_event, state) => callback(state)
    ipcRenderer.on('advice:changed', listener)
    return () => ipcRenderer.removeListener('advice:changed', listener)
  },
})
