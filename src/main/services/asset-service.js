/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */

/**
 * @typedef {Object} Asset
 * @property {Buffer} data
 * @property {string} contentType
 */

const MAX_CACHED = 100

/**
 * Images from the League client (profile icons for now), fetched with the client's credentials.
 * Only whitelisted asset kinds with numeric ids are served, so this cannot be used to reach
 * other LCU endpoints. Results are cached in memory; failures are not.
 *
 * @param {{ lcu: Pick<LcuClient, 'getRaw'> }} deps
 */
export function createAssetService({ lcu }) {
  /** @type {Map<string, Asset>} */
  const cache = new Map()

  /**
   * @param {string} key
   * @param {string} path
   * @returns {Promise<Asset | null>}
   */
  async function load(key, path) {
    const hit = cache.get(key)
    if (hit) return hit
    try {
      const { data, contentType } = await lcu.getRaw(path)
      const asset = { data, contentType: contentType ?? 'application/octet-stream' }
      cache.set(key, asset)
      if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value)
      return asset
    } catch {
      return null
    }
  }

  return {
    /**
     * @param {unknown} id  Profile icon id; anything but a small non-negative integer is refused.
     * @returns {Promise<Asset | null>}
     */
    getProfileIcon(id) {
      const n = typeof id === 'string' && /^\d{1,7}$/.test(id) ? Number(id) : id
      if (!Number.isInteger(n) || n < 0 || n > 9_999_999) return Promise.resolve(null)
      return load(`profile-icon/${n}`, `/lol-game-data/assets/v1/profile-icons/${n}.jpg`)
    },

    /**
     * Serve an `lcu-asset://<kind>/<id>` URL.
     *
     * @param {string} url
     * @returns {Promise<Asset | null>}
     */
    resolve(url) {
      let parsed
      try {
        parsed = new URL(url)
      } catch {
        return Promise.resolve(null)
      }
      const id = parsed.pathname.replace(/^\//, '')
      if (parsed.hostname === 'profile-icon') return this.getProfileIcon(id)
      return Promise.resolve(null)
    },
  }
}

/** @typedef {ReturnType<typeof createAssetService>} AssetService */
