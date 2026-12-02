import { join } from 'node:path'
import { app, BrowserWindow, shell } from 'electron'
import { APP_NAME } from '@shared/app-info.js'
import { WINDOW_THEME } from '@shared/window-theme.js'
import { registerIpc } from './ipc.js'
import { handleAssetProtocol, registerAssetScheme } from './protocol.js'
import { createServices } from './services/index.js'

function createWindow() {
  const win = new BrowserWindow({
    width: 1100,
    height: 720,
    show: false,
    title: APP_NAME,
    backgroundColor: WINDOW_THEME.background,
    // Custom title bar: the page draws the bar; Windows still draws the min/max/close buttons
    // (keeps snap layouts and native behaviour) in our colours.
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: WINDOW_THEME.titleBar,
      symbolColor: WINDOW_THEME.titleBarSymbols,
      height: WINDOW_THEME.titleBarHeight,
    },
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  win.once('ready-to-show', () => win.show())

  // No File/Edit/View menu bar (Windows/Linux). macOS keeps its app menu for standard shortcuts.
  win.setMenu(null)
  // The menu provided DevTools and reload shortcuts; keep them in development only.
  if (!app.isPackaged) {
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return
      const devTools = input.key === 'F12' || (input.control && input.shift && input.key === 'I')
      if (devTools) win.webContents.toggleDevTools()
      else if (input.control && input.key.toLowerCase() === 'r') win.webContents.reload()
      else return
      event.preventDefault()
    })
  }

  // Never let the app window navigate away or spawn windows; open links externally.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event) => event.preventDefault())

  if (process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    win.loadFile(join(import.meta.dirname, '../renderer/index.html'))
  }
}

// Must happen before the app is ready.
registerAssetScheme()

app.whenReady().then(async () => {
  const services = await createServices({ userDataDir: app.getPath('userData') })
  registerIpc(services)
  handleAssetProtocol(services)
  createWindow()
  services.connection.start()
  app.on('will-quit', () => services.connection.stop())
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
