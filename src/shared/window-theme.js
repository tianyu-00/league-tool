/**
 * Colours the main process needs before any CSS loads: the window background (no white flash on
 * startup) and the native window buttons Windows draws over the custom title bar.
 * Keep in sync with the @theme palette in src/renderer/src/index.css.
 */
export const WINDOW_THEME = Object.freeze({
  background: '#070b18', // --color-canvas
  titleBar: '#0e1528', // --color-surface
  titleBarSymbols: '#95a3c4', // --color-fg-muted
  // The TitleBar component is 36px (h-9) including its 1px bottom border. The native buttons'
  // area stops 1px short so it does not paint over that border.
  titleBarHeight: 35,
})
