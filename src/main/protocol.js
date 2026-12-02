import { protocol } from 'electron'
import { ASSET_SCHEME } from '@shared/assets.js'

/** @typedef {import('./services/index.js').Services} Services */

/** Declare the asset scheme. Must run before the app is ready. */
export function registerAssetScheme() {
  protocol.registerSchemesAsPrivileged([
    { scheme: ASSET_SCHEME, privileges: { standard: true, secure: true } },
  ])
}

/**
 * Serve `lcu-asset://` URLs (images from the League client) to the renderer. Delegates to the
 * asset service, which only serves whitelisted asset kinds; everything else is a 404.
 *
 * @param {Services} services
 */
export function handleAssetProtocol(services) {
  protocol.handle(ASSET_SCHEME, async (request) => {
    if (request.method !== 'GET') return new Response(null, { status: 405 })
    const asset = await services.assets.resolve(request.url)
    if (!asset) return new Response(null, { status: 404 })
    return new Response(asset.data, {
      headers: { 'content-type': asset.contentType, 'cache-control': 'max-age=3600' },
    })
  })
}
