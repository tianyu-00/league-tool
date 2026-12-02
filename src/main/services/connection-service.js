/** @typedef {import('../lcu/connection.js').LcuConnection} LcuConnection */
/** @typedef {import('../lcu/connection.js').LcuConnectionState} LcuConnectionState */
/** @typedef {import('../lcu/types.js').LcuEvent} LcuEvent */

/**
 * The League client connection, for other services.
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
    /**
     * Websocket events from the client. High volume: filter by `uri`.
     *
     * @param {(event: LcuEvent) => void} listener
     * @returns {() => void} unsubscribe
     */
    onEvent(listener) {
      connection.on('event', listener)
      return () => connection.off('event', listener)
    },
  }
}

/** @typedef {ReturnType<typeof createConnectionService>} ConnectionService */
