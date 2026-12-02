import { HistoryIcon, HomeIcon, SettingsIcon } from './icons.jsx'

export const PAGES = [
  { id: 'home', label: 'Home', Icon: HomeIcon },
  { id: 'settings', label: 'Settings', Icon: SettingsIcon },
  { id: 'history', label: 'Match history', Icon: HistoryIcon, disabled: true },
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
 * }} props
 */
export default function Sidebar({ page, onNavigate, collapsed, status }) {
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
          return (
            <li key={id}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onNavigate(id)}
                aria-current={active ? 'page' : undefined}
                aria-label={label}
                title={disabled ? `${label} (coming later)` : collapsed ? label : undefined}
                className={`flex h-9 w-full items-center gap-3 rounded-md px-2 text-sm whitespace-nowrap focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none ${
                  active
                    ? 'bg-raised text-fg [&_svg]:text-accent'
                    : 'text-fg-muted enabled:hover:bg-raised/60 enabled:hover:text-fg'
                } disabled:cursor-not-allowed disabled:opacity-40`}
              >
                <Icon className="size-5 shrink-0" />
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
