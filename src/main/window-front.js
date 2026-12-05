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

/**
 * When the match starts the game's own window appears a second or two after the loading screen
 * begins, and it opens on top of ours. So the window is brought forward several times over the
 * first few seconds, the later ones landing after the game window is there (seen with a window
 * recorder, 2026-12-05). Each request is one `bringToFront`.
 *
 * @param {Parameters<typeof bringToFront>[0]} win
 * @param {{
 *   delays?: number[],
 *   schedule?: (fn: () => void, ms: number) => unknown,
 *   log?: (message: string) => void,
 * }} [options]  delays: milliseconds after the request for each attempt.
 */
export function bringToFrontSoon(
  win,
  { delays = [0, 1500, 3000, 5000], schedule = setTimeout, log = () => {} } = {},
) {
  delays.forEach((ms, i) => {
    schedule(() => {
      log(`bring to front, attempt ${i + 1} of ${delays.length} (after ${ms} ms)`)
      bringToFront(win)
    }, ms)
  })
}
