import objectivesUrl from '@/assets/objectives/objectives.png'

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

export function HomeIcon(props) {
  return (
    <Icon {...props}>
      <path d="M4 11 12 4l8 7" />
      <path d="M6 10v9h12v-9" />
      <path d="M10 19v-5h4v5" />
    </Icon>
  )
}

export function MayhemIcon(props) {
  return (
    <Icon {...props}>
      <path d="M13 3 5 13.5h6L10 21l8-10.5h-6z" />
    </Icon>
  )
}

export function ChampSelectIcon(props) {
  return (
    <Icon {...props}>
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5" />
      <circle cx="17" cy="9" r="2.25" />
      <path d="M16.5 14.2c2.4.1 4 1.7 4 4.3" />
    </Icon>
  )
}

export function RefreshIcon(props) {
  return (
    <Icon {...props}>
      <path d="M20 12a8 8 0 0 1-14 5.3" />
      <path d="M4 12a8 8 0 0 1 14-5.3" />
      <path d="M18 3v4h-4" />
      <path d="M6 21v-4h4" />
    </Icon>
  )
}

export function AutomationIcon(props) {
  return (
    <Icon {...props}>
      <rect x="5" y="8.5" width="14" height="10" rx="2.5" />
      <path d="M12 8.5V5.5" />
      <circle cx="12" cy="4.5" r="1" />
      <circle cx="9.5" cy="13.5" r="1" />
      <circle cx="14.5" cy="13.5" r="1" />
      <path d="M3 12.5v2M21 12.5v2" />
    </Icon>
  )
}

/** An elbow arrow: a setting that belongs to the one above it. */
export function SubSettingIcon(props) {
  return (
    <Icon {...props}>
      <path d="M5 4v8a3 3 0 0 0 3 3h11" />
      <path d="m15 11 4 4-4 4" />
    </Icon>
  )
}

export function PostGameIcon(props) {
  return (
    <Icon {...props}>
      <path d="M5 21V4" />
      <path d="M5 4h12l-2 4 2 4H5" />
    </Icon>
  )
}

export function LogIcon(props) {
  return (
    <Icon {...props}>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M15 3v4h4" />
      <path d="M9 12h7" />
      <path d="M9 15.5h7" />
      <path d="M9 19h4" />
    </Icon>
  )
}

export function RewardsIcon(props) {
  return (
    <Icon {...props}>
      <rect x="3" y="8" width="18" height="4" rx="1" />
      <path d="M12 8v13" />
      <path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
      <path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5" />
    </Icon>
  )
}

export function FolderIcon(props) {
  return (
    <Icon {...props}>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </Icon>
  )
}

export function DownloadIcon(props) {
  return (
    <Icon {...props}>
      <path d="M12 4v11" />
      <path d="M7 10l5 5 5-5" />
      <path d="M5 20h14" />
    </Icon>
  )
}

export function PlayIcon(props) {
  return (
    <Icon {...props}>
      <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
    </Icon>
  )
}

export function ArrowUpIcon(props) {
  return (
    <Icon {...props}>
      <path d="M12 19V5" />
      <path d="M6 11l6-6 6 6" />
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
 * Frame of each objective in the client's objective sprite (assets/objectives), keyed by the
 * objective names in the match data.
 */
const OBJECTIVE_FRAMES = {
  tower: 0,
  inhibitor: 1,
  baron: 2,
  dragon: 3,
  riftHerald: 4,
  horde: 5,
  atakhan: 6,
}
const FRAME_COUNT = 7

/**
 * An objective icon, as drawn by the client (grey, with its detail).
 *
 * @param {{ kind: string, className?: string }} props
 */
export function ObjectiveIcon({ kind, className = 'size-4' }) {
  const frame = OBJECTIVE_FRAMES[kind]
  if (frame === undefined) return null
  const sprite = {
    backgroundImage: `url(${objectivesUrl})`,
    backgroundSize: `100% ${FRAME_COUNT * 100}%`,
    backgroundPosition: `0 ${(frame / (FRAME_COUNT - 1)) * 100}%`,
    backgroundRepeat: 'no-repeat',
  }
  return <span className={`inline-block shrink-0 ${className}`} style={sprite} aria-hidden="true" />
}
