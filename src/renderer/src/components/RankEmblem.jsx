import unrankedUrl from '@/assets/ranked/unranked.png'
import { emblemUrl } from '@/lib/ranked.js'

// The tier emblem files are the client's originals: a 16:9 canvas (1280x720, or 2560x1440 at the
// same proportions) with the emblem in the middle. This square, in 1280x720 coordinates, frames all
// ten emblems the same way, so their relative sizes match the client. The image is shown full size
// behind a clipping square instead of being cropped or resized on disk.
const FRAME = { x: 474, y: 175, side: 332 }
const IMAGE_STYLE = {
  position: 'absolute',
  width: `${(1280 / FRAME.side) * 100}%`,
  height: `${(720 / FRAME.side) * 100}%`,
  left: `${(-FRAME.x / FRAME.side) * 100}%`,
  top: `${(-FRAME.y / FRAME.side) * 100}%`,
  maxWidth: 'none',
}

/**
 * A ranked tier emblem. Without a tier (unranked) it shows the unranked emblem, which is already
 * a square image framed like the others, so it is shown whole.
 *
 * @param {{ tier: string | null, className?: string }} props  className sets the size.
 */
export default function RankEmblem({ tier, className = 'size-14' }) {
  const src = emblemUrl(tier)
  if (!src) {
    return (
      <img
        src={unrankedUrl}
        alt=""
        className={`block shrink-0 object-contain ${className}`}
        aria-hidden="true"
        draggable={false}
      />
    )
  }
  return (
    <span className={`relative block shrink-0 overflow-hidden ${className}`} aria-hidden="true">
      <img src={src} alt="" style={IMAGE_STYLE} draggable={false} />
    </span>
  )
}
