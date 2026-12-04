/**
 * Brings the app window in front of whatever is on screen (the League client, a borderless game),
 * for when a page opens by itself at the start or the end of a match. Restores it first if it is
 * minimised. Windows does not let a window that is not in front take focus by asking nicely, so the
 * window is put on top for a moment and then let go: it stays in front of the other windows without
 * staying "always on top".
 *
 * @param {Pick<import('electron').BrowserWindow, 'isDestroyed' | 'isMinimized' | 'restore' | 'show' | 'setAlwaysOnTop' | 'moveTop' | 'focus'>} win
 */
export function bringToFront(win) {
  if (win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.setAlwaysOnTop(true)
  win.moveTop()
  win.setAlwaysOnTop(false)
  win.focus()
}
