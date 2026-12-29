/**
 * The key that hides and shows the item advice. It is registered only while a game is on and the
 * advice is working, so it takes the key from other programs for no longer than that. Without
 * the game window focused it still fires (the overlay never takes focus), so pick a key you do
 * not need in the game.
 *
 * @param {{
 *   globalShortcut: Pick<import('electron').GlobalShortcut, 'register' | 'unregister'>,
 *   advice: Pick<import('../services/item-advice-service.js').ItemAdviceService, 'get' | 'onChange' | 'toggle'>,
 *   settings: Pick<import('../services/settings-service.js').SettingsService, 'get' | 'onChange'>,
 *   log?: (message: string) => void,
 * }} deps
 */
export function createAdviceHotkey({ globalShortcut, advice, settings, log = () => {} }) {
  /** @type {string | null} */
  let registered = null

  function sync() {
    const wanted = advice.get().active ? settings.get().adviceHotkey : null
    if (wanted === registered) return
    if (registered) globalShortcut.unregister(registered)
    registered = null
    if (!wanted) return
    try {
      if (globalShortcut.register(wanted, () => advice.toggle())) registered = wanted
      else log(`The key ${wanted} for the item advice is taken by another program.`)
    } catch {
      log(`The key ${wanted} is not a valid key for the item advice.`)
    }
  }
  advice.onChange(sync)
  settings.onChange(sync)
  sync()

  return {
    stop() {
      if (registered) globalShortcut.unregister(registered)
      registered = null
    },
  }
}
