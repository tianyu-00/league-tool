import { app, ipcMain } from 'electron'
import { IPC } from '@shared/ipc-channels.js'

/**
 * Registers every IPC handler. Handlers delegate to the service layer
 * (src/main/services); they never talk to LCU or SGP directly.
 */
export function registerIpc() {
  ipcMain.handle(IPC.APP_GET_INFO, () => ({ version: app.getVersion() }))
}
