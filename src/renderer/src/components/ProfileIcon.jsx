import { useState } from 'react'
import { profileIconUrl } from '@shared/assets.js'

/**
 * A player's profile icon, loaded from the League client through main. Falls back to the first
 * letter of the name if the image cannot be loaded (client closed, unknown icon).
 *
 * @param {{ iconId: number, name: string, className?: string }} props
 */
export default function ProfileIcon({ iconId, name, className = 'size-16' }) {
  const [failedId, setFailedId] = useState(/** @type {number | null} */ (null))
  const frame = `${className} shrink-0 overflow-hidden rounded-xl ring-1 ring-line-strong`

  if (failedId === iconId) {
    return (
      <div
        className={`${frame} flex items-center justify-center bg-raised text-xl font-semibold text-fg-muted`}
        aria-hidden="true"
      >
        {name.trim().charAt(0).toUpperCase() || '?'}
      </div>
    )
  }
  return (
    <img
      src={profileIconUrl(iconId)}
      alt=""
      className={`${frame} bg-raised object-cover`}
      onError={() => setFailedId(iconId)}
      draggable={false}
    />
  )
}
