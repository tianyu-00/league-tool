import { IPC } from '@shared/ipc-channels.js'

/**
 * The overlay window: transparent, frameless, always on top, click-through and never focused, so
 * the game keeps the keyboard and mouse. It covers the main display (the game is expected to fill
 * it, borderless) and is only on screen while the overlay has something to show.
 *
 * @param {{
 *   BrowserWindow: typeof import('electron').BrowserWindow,
 *   screen: Pick<import('electron').Screen, 'getPrimaryDisplay'>,
 *   preload: string,
 *   loadPage: (win: import('electron').BrowserWindow) => Promise<unknown>,
 *   overlay: import('../services/overlay-service.js').OverlayService,
 *   augments: Pick<import('../services/augment-service.js').AugmentService, 'get' | 'onChange'>,
 * }} deps
 */
export function createOverlayWindow({
  BrowserWindow,
  screen,
  preload,
  loadPage,
  overlay,
  augments,
}) {
  /** @type {import('electron').BrowserWindow | null} */
  let win = null

  function ensure() {
    if (win && !win.isDestroyed()) return win
    const { x, y, width, height } = screen.getPrimaryDisplay().bounds
    win = new BrowserWindow({
      x,
      y,
      width,
      height,
      show: false,
      transparent: true,
      frame: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      webPreferences: {
        preload,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    })
    // Windows trims a new window to the work area (the screen minus the taskbar); the overlay must
    // match the game's full height or its boxes would not line up with the cards.
    win.setBounds({ x, y, width, height })
    // Above a borderless fullscreen game; clicks and keys go to whatever is underneath.
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setIgnoreMouseEvents(true)
    win.setMenu(null)
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (event) => event.preventDefault())
    loadPage(win).catch((error) => console.warn('Could not load the overlay page:', error))
    return win
  }

  function close() {
    if (win && !win.isDestroyed()) win.destroy()
    win = null
  }

  overlay.onChange((state) => {
    if (!state.visible) {
      if (win && !win.isDestroyed()) win.hide()
      return
    }
    const target = ensure()
    // The page asks for the state when it loads; a push covers a window that is already open.
    target.webContents.send(IPC.OVERLAY_CHANGED, state)
    target.showInactive()
  })
  // A game that is over frees the window.
  augments.onChange((state) => {
    if (state.status !== 'watching') close()
  })

  return { close }
}
