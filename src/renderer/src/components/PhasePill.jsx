import { phaseLabel, phaseTone } from '@/lib/gameflow.js'

const TONES = {
  idle: { dot: 'bg-fg-faint', text: 'text-fg-muted' },
  active: { dot: 'bg-accent', text: 'text-fg' },
  waiting: { dot: 'bg-warn animate-pulse', text: 'text-fg' },
  playing: { dot: 'bg-ok', text: 'text-fg' },
  after: { dot: 'bg-fg-subtle', text: 'text-fg-soft' },
}

/**
 * The client's current game status (Idle, In lobby, In queue, …) as a coloured pill.
 *
 * @param {{ phase: string | null }} props
 */
export default function PhasePill({ phase }) {
  const label = phaseLabel(phase)
  if (!label) return null
  const { dot, text } = TONES[phaseTone(phase)]
  return (
    <span
      role="status"
      aria-label={`Game status: ${label}`}
      className={`inline-flex shrink-0 items-center gap-2 rounded-full border border-line bg-raised px-3 py-1.5 text-sm ${text}`}
    >
      <span className={`size-2 rounded-full ${dot}`} />
      {label}
    </span>
  )
}
