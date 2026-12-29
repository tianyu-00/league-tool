import { join } from 'node:path'
import { app, BrowserWindow, desktopCapturer, screen, shell } from 'electron'
import { APP_NAME } from '@shared/app-info.js'
import { titleBarHeight } from '@shared/ui-scale.js'
import { WINDOW_THEME } from '@shared/window-theme.js'
import { registerIpc } from './ipc.js'
import { handleAssetProtocol, registerAssetScheme } from './protocol.js'
import { createAdviceKey } from './overlay/advice-key.js'
import { createKeyWatcher } from './overlay/key-watcher.js'
import { createOverlayWindow } from './overlay/window.js'
import { createServices } from './services/index.js'
import { createScreenCapture } from './vision/capture.js'
import icon from '../../resources/icon.png?asset'

/** @param {number} uiScale  Interface size from the settings. */
// When the window was last moved or resized: the augment overlay takes no screen pictures while
// it is, so dragging stays smooth.
let lastWindowChange = 0

// The app's own windows, the ones with the custom title bar. The overlay window is not one: it has
// no title bar, and asking it to resize one throws.
const appWindows = new Set()

function createWindow(uiScale) {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 560,
    show: false,
    title: APP_NAME,
    icon,
    backgroundColor: WINDOW_THEME.background,
    // Custom title bar: the page draws the bar; Windows still draws the min/max/close buttons
    // (keeps snap layouts and native behaviour) in our colours.
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: WINDOW_THEME.titleBar,
      symbolColor: WINDOW_THEME.titleBarSymbols,
      height: titleBarHeight(uiScale),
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
  appWindows.add(win)
  win.on('closed', () => appWindows.delete(win))
  for (const event of ['will-move', 'move', 'will-resize', 'resize']) {
    win.on(event, () => (lastWindowChange = Date.now()))
  }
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
  const services = await createServices({
    userDataDir: app.getPath('userData'),
    openPath: (path) => shell.openPath(path),
    capture: createScreenCapture({ desktopCapturer, screen }),
    appVersion: app.getVersion(),
    isPackaged: app.isPackaged,
    // No screen pictures while the app's window is being moved or is the window in use (typing in
    // it): a picture is read on the main process, which also delivers the window's key presses.
    windowMoving: () =>
      Date.now() - lastWindowChange < 1500 ||
      [...appWindows].some((win) => !win.isDestroyed() && win.isFocused()),
  })
  registerIpc(services)
  services.update.start()
  const overlayWindow = createOverlayWindow({
    BrowserWindow,
    screen,
    preload: join(import.meta.dirname, '../preload/overlay.cjs'),
    loadPage: (win) =>
      process.env.ELECTRON_RENDERER_URL
        ? win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/overlay.html`)
        : win.loadFile(join(import.meta.dirname, '../renderer/overlay.html')),
    overlay: services.overlay,
    augments: services.augments,
    advice: services.itemAdvice,
  })
  const adviceKey = createAdviceKey({
    watcher: createKeyWatcher(),
    advice: services.itemAdvice,
    settings: services.settings,
    log: (message) => console.warn(message),
  })
  handleAssetProtocol(services)
  createWindow(services.settings.get().uiScale)
  // Keep the native window buttons as tall as the page's title bar when the size changes.
  services.settings.onChange((settings) => {
    for (const win of appWindows) {
      win.setTitleBarOverlay({ height: titleBarHeight(settings.uiScale) })
    }
  })
  services.connection.start()
  app.on('will-quit', () => {
    services.connection.stop()
    services.augments.stop()
    services.itemAdvice.stop()
    adviceKey.stop()
    overlayWindow.close()
  })
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow(services.settings.get().uiScale)
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
