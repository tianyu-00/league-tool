import GameIcon from '@/components/GameIcon.jsx'
import { RARITY_RING } from '@/lib/mayhem.js'

/**
 * An augment's icon with a border in its rarity's colour.
 *
 * @param {{
 *   id: number,
 *   rarity: 'silver' | 'gold' | 'prismatic' | null | undefined,
 *   name?: string,
 *   className?: string,
 * }} props
 */
export default function AugmentIcon({ id, rarity, name, className = 'size-8' }) {
  return (
    <GameIcon
      kind="augment"
      id={id}
      title={name}
      className={`${className} ${rarity ? RARITY_RING[rarity] : ''}`}
    />
  )
}
