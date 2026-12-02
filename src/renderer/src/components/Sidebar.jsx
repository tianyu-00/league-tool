import { APP_NAME } from '@shared/app-info.js'
import { HistoryIcon, HomeIcon, SettingsIcon, SidebarIcon } from './icons.jsx'

export const PAGES = [
  { id: 'home', label: 'Home', Icon: HomeIcon },
  { id: 'settings', label: 'Settings', Icon: SettingsIcon },
  { id: 'history', label: 'Match history', Icon: HistoryIcon, disabled: true },
]

const STATUS = {
  connected: { text: 'Connected', dot: 'bg-emerald-500' },
  connecting: { text: 'Connecting…', dot: 'bg-amber-400 animate-pulse' },
  disconnected: { text: 'Client not running', dot: 'bg-slate-500' },
}

/**
 * Left navigation. Collapsed, it is an icon-only rail; labels move to tooltips and aria-labels.
 *
 * @param {{
 *   page: string,
 *   onNavigate: (page: string) => void,
 *   collapsed: boolean,
 *   onToggle: () => void,
 *   status: 'disconnected' | 'connecting' | 'connected',
 * }} props
 */
export default function Sidebar({ page, onNavigate, collapsed, onToggle, status }) {
  const { text, dot } = STATUS[status] ?? STATUS.disconnected

  return (
    <nav
      aria-label="Main"
      className={`flex shrink-0 flex-col overflow-hidden border-r border-slate-800 bg-slate-900 transition-[width] duration-200 ${
        collapsed ? 'w-14' : 'w-56'
      }`}
    >
      <div className="flex h-14 items-center gap-2 px-2.5">
        <button
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="flex size-9 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:outline-none"
        >
          <SidebarIcon collapsed={collapsed} />
        </button>
        {!collapsed && (
          <span className="truncate font-semibold whitespace-nowrap text-slate-100">
            {APP_NAME}
          </span>
        )}
      </div>

      <ul className="flex flex-1 flex-col gap-1 px-2.5 pt-2">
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
                className={`flex h-9 w-full items-center gap-3 rounded-md px-2 text-sm whitespace-nowrap focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:outline-none ${
                  active
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 enabled:hover:bg-slate-800/60 enabled:hover:text-slate-100'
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
        className="flex h-12 items-center gap-3 border-t border-slate-800 px-[1.375rem] text-xs whitespace-nowrap text-slate-400"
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
