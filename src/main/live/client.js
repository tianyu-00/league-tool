import https from 'node:https'

/**
 * Riot's Live Client Data API: the game's own local API, which only answers while a game runs (and
 * not for the first seconds of loading). It serves the names and details the game itself shows
 * the player. Its certificate is self-signed, so TLS verification is relaxed for this loopback
 * address only (as for the League client's local API).
 *
 * @param {{ port?: number, timeoutMs?: number }} [options]
 */
export function createLiveClient({ port = 2999, timeoutMs = 3000 } = {}) {
  return {
    /**
     * @param {string} path  e.g. `/liveclientdata/playerlist`
     * @returns {Promise<unknown>}  The parsed JSON; rejects when the game does not answer.
     */
    get(path) {
      return new Promise((resolve, reject) => {
        const request = https.request(
          { host: '127.0.0.1', port, path, rejectUnauthorized: false, timeout: timeoutMs },
          (response) => {
            let body = ''
            response.on('data', (chunk) => (body += chunk))
            response.on('end', () => {
              if (response.statusCode !== 200) {
                reject(new Error(`The game answered ${response.statusCode}`))
                return
              }
              try {
                resolve(JSON.parse(body))
              } catch {
                reject(new Error('The game answered with something that is not JSON'))
              }
            })
          },
        )
        request.on('timeout', () => request.destroy(new Error('The game did not answer in time')))
        request.on('error', reject)
        request.end()
      })
    },
  }
}

/** @typedef {ReturnType<typeof createLiveClient>} LiveClient */
