import { APP_NAME } from '@shared/app-info.js'
import { SidebarIcon } from './icons.jsx'

/**
 * Custom window title bar. The whole bar drags the window (double-click maximises); controls
 * opt out with `no-drag`. The native window buttons are drawn by the OS on top of the bar's
 * right side; the `titlebar-area-*` env() values keep our content out from under them (and from
 * under the macOS traffic lights on the left).
 *
 * @param {{ collapsed: boolean, onToggle: () => void }} props
 */
export default function TitleBar({ collapsed, onToggle }) {
  return (
    <header
      className="drag flex h-9 shrink-0 items-center gap-2 border-b border-line bg-surface select-none"
      style={{
        paddingLeft: 'calc(env(titlebar-area-x, 0px) + 0.625rem)',
        paddingRight: 'calc(100vw - env(titlebar-area-x, 0px) - env(titlebar-area-width, 100vw))',
      }}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        aria-expanded={!collapsed}
        title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        className="no-drag flex h-7 w-9 shrink-0 items-center justify-center rounded-md text-fg-muted hover:bg-raised hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
      >
        <SidebarIcon collapsed={collapsed} className="size-[1.125rem]" />
      </button>
      <span className="truncate text-sm font-semibold text-fg-soft">{APP_NAME}</span>
    </header>
  )
}
