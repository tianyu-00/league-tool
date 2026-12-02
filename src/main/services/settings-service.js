import { EventEmitter } from 'node:events'

/** @typedef {import('../settings/store.js').Settings} Settings */
/** @typedef {import('../settings/store.js').SettingsStore} SettingsStore */

/**
 * App settings for the UI and for other services.
 *
 * @param {{ store: SettingsStore }} deps  A store that has already been loaded.
 */
export function createSettingsService({ store }) {
  const emitter = new EventEmitter()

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
      emitter.emit('change', settings)
      return settings
    },

    /**
     * @param {(settings: Settings) => void} listener
     * @returns {() => void} unsubscribe
     */
    onChange(listener) {
      emitter.on('change', listener)
      return () => emitter.off('change', listener)
    },
  }
}

/** @typedef {ReturnType<typeof createSettingsService>} SettingsService */
