import { APP_NAME } from '@shared/app-info.js'
import { profileIconUrl } from '@shared/assets.js'
import { SidebarIcon } from './icons.jsx'

/**
 * Custom window title bar with the player tabs. The bar drags the window (double-click maximises);
 * controls opt out with `no-drag`. The native window buttons are drawn by the OS on top of the
 * bar's right side; the `titlebar-area-*` env() values keep our content out from under them (and
 * from under the macOS traffic lights on the left).
 *
 * @param {{
 *   collapsed: boolean,
 *   onToggle: () => void,
 *   tabs?: import('@/lib/tabs.js').Tab[],
 *   activeTab?: string | null,
 *   self?: import('@/lib/tabs.js').TabPlayer | null,
 *   onSelectTab?: (id: string) => void,
 *   onCloseTab?: (id: string) => void,
 *   actions?: import('react').ReactNode,
 * }} props
 *   activeTab: highlighted tab, or null when another page (Settings) is shown.
 *   self: the logged-in player, labelling the first tab.
 */
export default function TitleBar({
  collapsed,
  onToggle,
  tabs = [],
  activeTab = null,
  self = null,
  onSelectTab,
  onCloseTab,
  actions = null,
}) {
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
      <span className="shrink-0 truncate pr-2 text-sm font-semibold text-fg-soft">{APP_NAME}</span>

      {tabs.length > 0 && (
        // The strip itself still drags the window between and after the tabs.
        <div
          role="tablist"
          aria-label="Players"
          className="flex h-full min-w-0 [scrollbar-width:none] items-end gap-1 overflow-x-auto"
        >
          {tabs.map((tab) => (
            <PlayerTab
              key={tab.id}
              tab={tab}
              player={tab.puuid ? tab.player : self}
              active={tab.id === activeTab}
              onSelect={() => onSelectTab?.(tab.id)}
              onClose={tab.puuid ? () => onCloseTab?.(tab.id) : undefined}
            />
          ))}
        </div>
      )}

      {/* At the right, left of the window buttons (the header's padding keeps them apart). */}
      {actions && <div className="ml-auto flex shrink-0 items-center gap-1">{actions}</div>}
    </header>
  )
}

/**
 * @param {{ tab: import('@/lib/tabs.js').Tab, player: import('@/lib/tabs.js').TabPlayer | null,
 *   active: boolean, onSelect: () => void, onClose?: () => void }} props
 */
function PlayerTab({ tab, player, active, onSelect, onClose }) {
  const label = player ? `${player.gameName}#${player.tagLine}` : tab.puuid ? 'Loading…' : 'You'
  return (
    <div
      className={`no-drag group flex h-7 max-w-52 shrink-0 items-center rounded-t-md border border-b-0 text-xs ${
        active
          ? 'border-line bg-canvas text-fg'
          : 'border-transparent text-fg-muted hover:bg-raised/60 hover:text-fg'
      }`}
    >
      <button
        type="button"
        role="tab"
        aria-selected={active}
        title={label}
        onClick={onSelect}
        onAuxClick={(e) => {
          // Middle click closes, like browser tabs.
          if (e.button === 1 && onClose) onClose()
        }}
        className="flex h-full min-w-0 items-center gap-1.5 pr-1 pl-2 focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none"
      >
        {player ? (
          <img
            src={profileIconUrl(player.profileIconId)}
            alt=""
            className="size-4 shrink-0 rounded-sm bg-raised"
            draggable={false}
          />
        ) : (
          <span className="size-4 shrink-0 rounded-sm bg-raised" aria-hidden="true" />
        )}
        <span className="truncate font-medium">{player?.gameName ?? label}</span>
        {player && <span className="shrink-0 text-fg-subtle">#{player.tagLine}</span>}
      </button>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${label}`}
          title="Close"
          className="mr-1 flex size-4 shrink-0 items-center justify-center rounded text-fg-subtle hover:bg-raised hover:text-fg focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none"
        >
          <svg
            viewBox="0 0 24 24"
            className="size-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      )}
    </div>
  )
}
