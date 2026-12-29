import { parseKeys } from './keys.js'

/**
 * Shows the item advice while the player holds a key (Tab by default, the same key as the game's
 * scoreboard). The key is watched only while a game is on and the advice is working, and it is not
 * taken from the game: the watcher only looks at whether it is down.
 *
 * @param {{
 *   watcher: Pick<import('./key-watcher.js').KeyWatcher, 'start'>,
 *   advice: Pick<import('../services/item-advice-service.js').ItemAdviceService, 'get' | 'onChange' | 'setHeld'>,
 *   settings: Pick<import('../services/settings-service.js').SettingsService, 'get' | 'onChange'>,
 *   log?: (message: string) => void,
 * }} deps
 */
export function createAdviceKey({ watcher, advice, settings, log = () => {} }) {
  /** @type {string | null} */
  let watching = null
  /** @type {(() => void) | null} */
  let stopWatching = null

  function stop() {
    stopWatching?.()
    stopWatching = null
    watching = null
  }

  function sync() {
    const wanted = advice.get().active ? settings.get().adviceKey : null
    if (wanted === watching) return
    stop()
    advice.setHeld(false)
    if (!wanted) return
    const codes = parseKeys(wanted)
    if (!codes) {
      log(`The key "${wanted}" for the item advice is not one the app knows.`)
      return
    }
    watching = wanted
    stopWatching = watcher.start(codes, (held) => advice.setHeld(held))
  }
  advice.onChange(sync)
  settings.onChange(sync)
  sync()

  return { stop }
}
