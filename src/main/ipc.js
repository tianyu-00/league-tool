import { app, BrowserWindow, ipcMain } from 'electron'
import { IPC } from '@shared/ipc-channels.js'

/** @typedef {import('./services/index.js').Services} Services */

/**
 * Registers every IPC handler. Handlers delegate to the service layer
 * (src/main/services); they never talk to LCU or SGP directly.
 *
 * @param {Services} services
 */
export function registerIpc(services) {
  ipcMain.handle(IPC.APP_GET_INFO, () => ({ version: app.getVersion() }))

  ipcMain.handle(IPC.LCU_STATUS, () => services.connection.getStatus())
  services.connection.onStatusChange((status) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.LCU_STATUS_CHANGED, status)
    }
  })
}
