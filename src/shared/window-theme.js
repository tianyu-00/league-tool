/**
 * Colours the main process needs before any CSS loads: the window background (no white flash on
 * startup) and the native window buttons Windows draws over the custom title bar.
 * Keep in sync with the @theme palette in src/renderer/src/index.css.
 */
export const WINDOW_THEME = Object.freeze({
  background: '#070b18', // --color-canvas
  titleBar: '#0e1528', // --color-surface
  titleBarSymbols: '#95a3c4', // --color-fg-muted
  // The window-buttons height depends on the interface size: see titleBarHeight() in ui-scale.js.
})
