/** @typedef {import('../settings/store.js').Settings} Settings */
/** @typedef {import('../settings/store.js').SettingsStore} SettingsStore */

/**
 * App settings for the UI and for other services.
 *
 * @param {{ store: SettingsStore }} deps  A store that has already been loaded.
 */
export function createSettingsService({ store }) {
  /** @type {Set<(settings: Settings) => void>} */
  const listeners = new Set()

  return {
    /** @returns {Settings} */
    get: () => store.get(),

    /**
     * @param {unknown} patch  Untrusted; validated by the store.
     * @returns {Promise<Settings>}
     * @throws {import('../settings/store.js').SettingsValidationError}
     */
    async update(patch) {
      const settings = await store.update(patch)
      // One listener failing must not fail the save (it is done) or keep the others from hearing it.
      for (const listener of listeners) {
        try {
          listener(settings)
        } catch (error) {
          console.warn(
            'A settings listener failed:',
            /** @type {Error} */ (error)?.message ?? error,
          )
        }
      }
      return settings
    },

    /**
     * @param {(settings: Settings) => void} listener
     * @returns {() => void} unsubscribe
     */
    onChange(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/** @typedef {ReturnType<typeof createSettingsService>} SettingsService */
