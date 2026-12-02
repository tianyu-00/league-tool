/** @typedef {import('../lcu/client.js').LcuClient} LcuClient */
/** @typedef {import('./game-data-service.js').GameDataService} GameDataService */
/** @typedef {import('./game-data-service.js').GameDataKind} GameDataKind */

/**
 * @typedef {Object} Asset
 * @property {Buffer} data
 * @property {string} contentType
 */

// A match history page shows up to ~200 different item, champion, spell and augment icons.
const MAX_CACHED = 400
// Icon requests sent to the client at the same time.
const MAX_CONCURRENT = 4

/**
 * Asset kinds served over `lcu-asset://<kind>/<id>`. Profile and champion icons have fixed paths;
 * the rest are looked up in the client's game-data lists. Nothing else is served.
 *
 * @type {Record<string, { path?: (id: number) => string, list?: GameDataKind }>}
 */
const KINDS = {
  'profile-icon': { path: (id) => `/lol-game-data/assets/v1/profile-icons/${id}.jpg` },
  champion: { path: (id) => `/lol-game-data/assets/v1/champion-icons/${id}.png` },
  item: { list: 'item' },
  'summoner-spell': { list: 'summoner-spell' },
  rune: { list: 'rune' },
  'rune-style': { list: 'rune-style' },
  augment: { list: 'augment' },
}

/**
 * Images from the League client, fetched with the client's credentials. Only the kinds above with
 * numeric ids are served, so this cannot be used to reach other LCU endpoints. Results are cached
 * in memory (least recently used dropped first); failures are not cached.
 *
 * @param {{
 *   lcu: Pick<LcuClient, 'getRaw'>,
 *   gameData: Pick<GameDataService, 'iconPath'>,
 *   maxConcurrent?: number,
 * }} deps
 */
export function createAssetService({ lcu, gameData, maxConcurrent = MAX_CONCURRENT }) {
  /** @type {Map<string, Asset>} */
  const cache = new Map()
  /** @type {Map<string, Promise<Asset | null>>} */
  const inFlight = new Map()

  // A page of games asks for hundreds of icons at once; sending them all to the client in
  // parallel stalls the LCU for every other request. Only `maxConcurrent` run at a time.
  let running = 0
  /** @type {(() => void)[]} */
  const waiting = []

  /**
   * @template T
   * @param {() => Promise<T>} task
   * @returns {Promise<T>}
   */
  function limited(task) {
    return new Promise((resolve, reject) => {
      const run = () => {
        running++
        task()
          .then(resolve, reject)
          .finally(() => {
            running--
            waiting.shift()?.()
          })
      }
      if (running < maxConcurrent) run()
      else waiting.push(run)
    })
  }

  /**
   * @param {string} key
   * @param {string} path
   * @returns {Promise<Asset | null>}
   */
  function load(key, path) {
    const hit = cache.get(key)
    if (hit) {
      cache.delete(key)
      cache.set(key, hit)
      return Promise.resolve(hit)
    }
    // The same icon requested again while it is loading shares the one request.
    const pending = inFlight.get(key)
    if (pending) return pending

    const loading = limited(() => lcu.getRaw(path))
      .then(({ data, contentType }) => {
        const asset = { data, contentType: contentType ?? 'application/octet-stream' }
        cache.set(key, asset)
        if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value)
        return asset
      })
      .catch(() => null)
      .finally(() => inFlight.delete(key))
    inFlight.set(key, loading)
    return loading
  }

  /**
   * @param {string} kind
   * @param {unknown} rawId
   * @returns {Promise<Asset | null>}
   */
  async function get(kind, rawId) {
    const spec = Object.hasOwn(KINDS, kind) ? KINDS[kind] : null
    const id = typeof rawId === 'string' && /^\d{1,7}$/.test(rawId) ? Number(rawId) : rawId
    if (!spec || !Number.isInteger(id) || id < 0 || id > 9_999_999) return null

    const key = `${kind}/${id}`
    if (cache.has(key)) return load(key, '')
    const path = spec.path ? spec.path(id) : await gameData.iconPath(spec.list, id)
    return path ? load(key, path) : null
  }

  return {
    /**
     * @param {unknown} id  Profile icon id.
     * @returns {Promise<Asset | null>}
     */
    getProfileIcon: (id) => get('profile-icon', id),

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
      return get(parsed.hostname, parsed.pathname.replace(/^\//, ''))
    },
  }
}

/** @typedef {ReturnType<typeof createAssetService>} AssetService */
