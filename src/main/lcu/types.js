/**
 * LCU data shapes. Document only what the app uses; the LCU returns far more.
 *
 * @typedef {Object} LcuCredentials
 * @property {number} port
 * @property {string} password  Auth token from the lockfile (basic auth, user `riot`).
 * @property {string} protocol  Usually `https`.
 * @property {number} pid  LeagueClient process id (0 if unknown).
 * @property {'lockfile' | 'process'} source  Where the credentials were read from.
 */

/**
 * A JSON API event from the LCU websocket.
 *
 * @typedef {Object} LcuEvent
 * @property {string} uri  Resource that changed, e.g. `/lol-gameflow/v1/gameflow-phase`.
 * @property {'Create' | 'Update' | 'Delete'} eventType
 * @property {unknown} data  New value of the resource (null on Delete).
 */
export {}
