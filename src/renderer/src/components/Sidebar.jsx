import {
  ChampSelectIcon,
  HomeIcon,
  LogIcon,
  MayhemIcon,
  PostGameIcon,
  RewardsIcon,
  SettingsIcon,
} from './icons.jsx'

export const PAGES = [
  { id: 'history', label: 'Home', Icon: HomeIcon },
  { id: 'mayhem', label: 'Champion info', Icon: MayhemIcon },
  { id: 'match', label: 'Current match', Icon: ChampSelectIcon },
  { id: 'postgame', label: 'Post-game', Icon: PostGameIcon },
  { id: 'rewards', label: 'Rewards', Icon: RewardsIcon },
  { id: 'log', label: 'Log', Icon: LogIcon },
  { id: 'settings', label: 'Settings', Icon: SettingsIcon },
]

const STATUS = {
  connected: { text: 'Connected', dot: 'bg-ok' },
  connecting: { text: 'Connecting…', dot: 'bg-warn animate-pulse' },
  disconnected: { text: 'Client not running', dot: 'bg-fg-faint' },
}

/**
 * Left navigation. Collapsed, it is an icon-only rail; labels move to tooltips and aria-labels.
 * The collapse toggle lives in the title bar.
 *
 * @param {{
 *   page: string,
 *   onNavigate: (page: string) => void,
 *   collapsed: boolean,
 *   status: 'disconnected' | 'connecting' | 'connected',
 *   attention?: Record<string, boolean>,
 * }} props  attention: pages to mark with a dot (e.g. Mayhem during its champion select).
 */
export default function Sidebar({ page, onNavigate, collapsed, status, attention = {} }) {
  const { text, dot } = STATUS[status] ?? STATUS.disconnected

  return (
    <nav
      aria-label="Main"
      className={`flex shrink-0 flex-col overflow-hidden border-r border-line bg-surface transition-[width] duration-200 ${
        collapsed ? 'w-14' : 'w-56'
      }`}
    >
      <ul className="flex flex-1 flex-col gap-1 px-2.5 pt-3">
        {PAGES.map(({ id, label, Icon, disabled }) => {
          const active = id === page
          const flagged = !!attention[id] && !active
          return (
            <li key={id}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onNavigate(id)}
                aria-current={active ? 'page' : undefined}
                aria-label={flagged ? `${label} (in champion select)` : label}
                title={disabled ? `${label} (coming later)` : collapsed ? label : undefined}
                className={`flex h-9 w-full items-center gap-3 rounded-md px-2 text-sm whitespace-nowrap focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none ${
                  active
                    ? 'bg-raised text-fg [&_svg]:text-accent'
                    : 'text-fg-muted enabled:hover:bg-raised/60 enabled:hover:text-fg'
                } disabled:cursor-not-allowed disabled:opacity-40`}
              >
                <span className="relative shrink-0">
                  <Icon className="size-5" />
                  {flagged && (
                    <span className="absolute -top-0.5 -right-0.5 size-2 animate-pulse rounded-full bg-accent" />
                  )}
                </span>
                {!collapsed && <span className="truncate">{label}</span>}
              </button>
            </li>
          )
        })}
      </ul>

      <div
        className="flex h-12 items-center gap-3 border-t border-line px-[1.375rem] text-xs whitespace-nowrap text-fg-muted"
        title={collapsed ? text : undefined}
        role="status"
        aria-label={`League client: ${text}`}
      >
        <span className={`size-2.5 shrink-0 rounded-full ${dot}`} />
        {!collapsed && <span className="truncate">{text}</span>}
      </div>
    </nav>
  )
}
