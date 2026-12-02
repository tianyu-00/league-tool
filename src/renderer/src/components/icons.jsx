// Small inline SVG icons (24x24, stroke = currentColor). Decorative: the surrounding control
// carries the accessible name.

function Icon({ children, className = 'size-5' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

export function SettingsIcon(props) {
  return (
    <Icon {...props}>
      <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" />
      <circle cx="15" cy="6" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="18" r="2" />
    </Icon>
  )
}

export function HistoryIcon(props) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </Icon>
  )
}

export function SidebarIcon({ collapsed, ...props }) {
  return (
    <Icon {...props}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
      <path d={collapsed ? 'M13 10l2 2-2 2' : 'M16 10l-2 2 2 2'} />
    </Icon>
  )
}

/**
 * Objective glyphs for the game detail (filled, drawn to read at 14–16px). Keys match the
 * objective names in the match data.
 */
const OBJECTIVE_PATHS = {
  // Turret: cap, shaft, base.
  tower: 'M7 2h10l-1.5 4h-7zM9 7h6v10H9zM6 18h12v4H6z',
  // Inhibitor: a crystal.
  inhibitor: 'M12 2l6 8-6 12-6-12zM12 6.5 9 10.2l3 6.3 3-6.3z',
  // Dragon: horned head with a snout.
  dragon:
    'M3 3l6 4.5h6L21 3l-1.8 7.5L21 13l-4.5 2-1.5 6h-6l-1.5-6L3 13l1.8-2.5zM9 11a1 1 0 1 0 0 .01zM15 11a1 1 0 1 0 0 .01z',
  // Baron: crowned head with a wide jaw.
  baron:
    'M4 3l3 3 2-3 3 3 3-3 2 3 3-3v8c0 2-1 3.5-2.5 4.5L20 21l-4-2-4 3-4-3-4 2 1.5-5.5C4 14.5 3 13 3 11z',
  // Rift Herald: a single eye.
  riftHerald:
    'M2 12c3-5 6.5-7 10-7s7 2 10 7c-3 5-6.5 7-10 7S5 17 2 12zm10 3.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  // Voidgrubs: a segmented grub.
  horde: 'M5 16a4 4 0 0 1 4-4h6a4 4 0 0 1 0 8H9a4 4 0 0 1-4-4zM8 4l2 6M16 4l-2 6M12 3v7',
  // Atakhan: a flame.
  atakhan: 'M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 1.5-5 3-6 0 2 1 3 2 3 0-4-1-6 1-9z',
}

/** @param {{ kind: keyof typeof OBJECTIVE_PATHS, className?: string }} props */
export function ObjectiveIcon({ kind, className = 'size-3.5' }) {
  const d = OBJECTIVE_PATHS[kind]
  if (!d) return null
  // Voidgrubs' legs are lines, everything else is a filled shape.
  const stroked = kind === 'horde'
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      fillRule="evenodd"
      stroke={stroked ? 'currentColor' : 'none'}
      strokeWidth="1.75"
      strokeLinecap="round"
      className={className}
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  )
}
