/**
 * Images the League client serves need its credentials, so the renderer loads them through a
 * custom protocol handled in main. Only the asset kinds listed in main's asset service are served.
 */
export const ASSET_SCHEME = 'lcu-asset'

/**
 * @param {'profile-icon' | 'champion' | 'item' | 'summoner-spell' | 'rune' | 'rune-style' | 'augment'} kind
 * @param {number} id
 * @returns {string} e.g. `lcu-asset://champion/62`
 */
export function assetUrl(kind, id) {
  return `${ASSET_SCHEME}://${kind}/${id}`
}

/** @param {number} id */
export const profileIconUrl = (id) => assetUrl('profile-icon', id)
