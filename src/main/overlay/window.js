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
 *   advice: Pick<import('../services/item-advice-service.js').ItemAdviceService, 'get' | 'onChange'>,
 * }} deps
 */
export function createOverlayWindow({
  BrowserWindow,
  screen,
  preload,
  loadPage,
  overlay,
  augments,
  advice,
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

  // The window is on screen while the augment boxes have something to show, and for as long as the
  // item advice is working: showing a hidden transparent window again takes a noticeable moment,
  // and the advice has to appear the instant the key goes down. Empty, it is invisible and
  // click-through.
  const showing = () => overlay.get().visible || advice.get().active
  function refresh() {
    if (!showing()) {
      if (win && !win.isDestroyed()) win.hide()
      return
    }
    ensure().showInactive()
  }

  overlay.onChange((state) => {
    if (state.visible) {
      // The page asks for the state when it loads; a push covers a window that is already open.
      ensure().webContents.send(IPC.OVERLAY_CHANGED, state)
    } else if (win && !win.isDestroyed()) {
      win.webContents.send(IPC.OVERLAY_CHANGED, state)
    }
    refresh()
  })
  advice.onChange((state) => {
    // While the advice is working the window exists already, with its page loaded, so a push
    // reaches a ready page.
    if (state.active) ensure().webContents.send(IPC.ADVICE_CHANGED, state)
    else if (win && !win.isDestroyed()) win.webContents.send(IPC.ADVICE_CHANGED, state)
    refresh()
  })
  // A game that is over frees the window.
  augments.onChange((state) => {
    if (state.status !== 'watching' && !advice.get().active) close()
  })
  advice.onChange((state) => {
    if (!state.active && augments.get().status !== 'watching') close()
  })

  return { close }
}
