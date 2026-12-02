/**
 * Images the League client serves need its credentials, so the renderer loads them through a
 * custom protocol handled in main. Only the asset kinds listed in main's handler are served.
 */
export const ASSET_SCHEME = 'lcu-asset'

/**
 * @param {number} id
 * @returns {string} e.g. `lcu-asset://profile-icon/29`
 */
export function profileIconUrl(id) {
  return `${ASSET_SCHEME}://profile-icon/${id}`
}
