import { parseKeys } from './keys.js'

/**
 * Shows the item advice while the player holds a key (Tab by default, the same key as the game's
 * scoreboard), or, in the `press` mode, shows and hides it with each press. The key is watched only
 * while a game is on and the advice is working, and it is not taken from the game: the watcher only
 * looks at whether it is down.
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
  // The `press` mode: whether a press has turned the advice on.
  let toggled = false
  // Shown on its own since the game started, until the key is used once.
  let pinned = false
  /** @type {(() => void) | null} */
  let stopWatching = null

  function stop() {
    stopWatching?.()
    stopWatching = null
    watching = null
  }

  function sync() {
    const { adviceKey, adviceMode, adviceAtStart } = settings.get()
    const wanted = advice.get().active ? `${adviceMode}:${adviceKey}` : null
    if (wanted === watching) return
    stop()
    toggled = false
    pinned = false
    advice.setHeld(false)
    if (!wanted) return
    const codes = parseKeys(adviceKey)
    if (!codes) {
      log(`The key "${adviceKey}" for the item advice is not one the app knows.`)
      return
    }
    watching = wanted
    stopWatching = watcher.start(codes, (down) => {
      if (pinned) {
        // The first press ends the on-its-own display; it is held while the key stays down.
        if (!down) return
        pinned = false
        toggled = false
        return advice.setHeld(adviceMode === 'hold')
      }
      if (adviceMode === 'hold') return advice.setHeld(down)
      // A press counts when the key goes down; letting go changes nothing.
      if (down) {
        toggled = !toggled
        advice.setHeld(toggled)
      }
    })
    if (adviceAtStart) {
      pinned = true
      toggled = true
      advice.setHeld(true)
    }
  }
  advice.onChange(sync)
  settings.onChange(sync)
  sync()

  return { stop }
}
