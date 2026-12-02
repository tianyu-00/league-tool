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
export {}
