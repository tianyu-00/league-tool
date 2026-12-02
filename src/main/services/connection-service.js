/** @typedef {import('../lcu/connection.js').LcuConnection} LcuConnection */
/** @typedef {import('../lcu/connection.js').LcuConnectionState} LcuConnectionState */

/**
 * Connection status of the League client, for the UI.
 *
 * @param {{ connection: LcuConnection }} deps
 */
export function createConnectionService({ connection }) {
  return {
    start: () => connection.start(),
    stop: () => connection.stop(),
    /** @returns {LcuConnectionState} */
    getStatus: () => connection.state,
    /**
     * @param {(status: LcuConnectionState) => void} listener
     * @returns {() => void} unsubscribe
     */
    onStatusChange(listener) {
      connection.on('status', listener)
      return () => connection.off('status', listener)
    },
  }
}

/** @typedef {ReturnType<typeof createConnectionService>} ConnectionService */
