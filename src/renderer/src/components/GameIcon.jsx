import { useState } from 'react'
import { assetUrl } from '@shared/assets.js'

/**
 * An icon from the League client (champion, item, summoner spell, rune, augment …) served through
 * main. Empty or unknown ids, and images that fail to load, show an empty slot of the same size.
 *
 * @param {{
 *   kind: Parameters<typeof assetUrl>[0],
 *   id: number | null | undefined,
 *   title?: string,
 *   className?: string,
 *   rounded?: string,
 * }} props
 */
export default function GameIcon({ kind, id, title, className = 'size-6', rounded = 'rounded' }) {
  const [failed, setFailed] = useState(/** @type {number | null} */ (null))
  if (!id || failed === id) {
    return (
      <span className={`${className} ${rounded} block shrink-0 bg-raised`} aria-hidden="true" />
    )
  }
  return (
    <img
      src={assetUrl(kind, id)}
      alt={title ?? ''}
      title={title}
      className={`${className} ${rounded} block shrink-0 bg-raised object-cover`}
      onError={() => setFailed(id)}
      draggable={false}
      loading="lazy"
    />
  )
}
