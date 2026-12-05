import { useEffect, useId, useRef, useState } from 'react'
import { AUTOMATION_GROUPS, AUTOMATIONS, enabledCount } from '@/lib/automations.js'
import { AutomationIcon } from './icons.jsx'

/**
 * The title bar's automation button: a small panel of switches for the automations, so one can be
 * turned on or off without going to Settings. The switches are the settings themselves. The button
 * shows how many are on.
 *
 * @param {{
 *   settings: Record<string, any>,
 *   onChange: (patch: Record<string, boolean>) => void,
 *   onOpenSettings: () => void,
 * }} props
 */
export default function AutomationMenu({ settings, onChange, onOpenSettings }) {
  const [open, setOpen] = useState(false)
  // The row whose note shows: the one pointed at, or reached with the keyboard.
  const [noted, setNoted] = useState(/** @type {string | null} */ (null))
  const root = useRef(/** @type {HTMLDivElement | null} */ (null))
  const button = useRef(/** @type {HTMLButtonElement | null} */ (null))
  const panelId = useId()
  const count = enabledCount(settings)

  // Closes on a click anywhere else and on Escape (the focus goes back to the button).
  useEffect(() => {
    if (!open) return
    /** @param {PointerEvent} event */
    const onPointer = (event) => {
      if (root.current && !root.current.contains(/** @type {Node} */ (event.target))) setOpen(false)
    }
    /** @param {KeyboardEvent} event */
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setOpen(false)
        button.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={root} className="no-drag relative shrink-0">
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={count > 0 ? `Automations, ${count} on` : 'Automations'}
        title={count > 0 ? `Automations (${count} on)` : 'Automations'}
        className={`relative flex h-7 w-9 items-center justify-center rounded-md hover:bg-raised hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none ${
          open ? 'bg-raised text-fg' : 'text-fg-muted'
        }`}
      >
        <AutomationIcon className="size-[1.125rem]" />
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-0.5 right-0.5 flex size-3.5 items-center justify-center rounded-full bg-accent text-[0.5625rem] leading-none font-bold text-on-accent"
          >
            {count}
          </span>
        )}
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Automations"
          className="absolute top-full right-0 z-50 mt-1.5 w-80 rounded-lg border border-line-strong bg-surface p-1.5 shadow-2xl"
        >
          <p className="px-2.5 pt-1.5 pb-1 text-[0.6875rem] font-medium tracking-wide text-fg-subtle uppercase">
            Automations
          </p>
          {AUTOMATION_GROUPS.map((group) => (
            <section key={group} aria-label={group}>
              <h3 className="px-2.5 pt-2 pb-0.5 text-[0.625rem] font-semibold tracking-wider text-fg-faint uppercase">
                {group}
              </h3>
              <ul>
                {AUTOMATIONS.filter((automation) => automation.group === group).map(
                  (automation) => {
                    const id = `automation-${automation.key}`
                    const on = !!settings?.[automation.key]
                    return (
                      // The name and the switch only; what it does shows when the row is pointed at or
                      // reached with the keyboard (not after a mouse click, which also focuses the
                      // switch), and is the switch's description for a screen reader.
                      <li
                        key={automation.key}
                        className="relative"
                        onMouseEnter={() => setNoted(automation.key)}
                        onMouseLeave={() =>
                          setNoted((now) => (now === automation.key ? null : now))
                        }
                      >
                        <label
                          htmlFor={id}
                          className="flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-1.5 hover:bg-raised/60"
                        >
                          <span className="min-w-0 flex-1 text-sm font-medium text-fg">
                            {automation.label}
                          </span>
                          <input
                            id={id}
                            type="checkbox"
                            role="switch"
                            aria-describedby={`${id}-note`}
                            checked={on}
                            onFocus={(event) => {
                              if (event.target.matches(':focus-visible')) setNoted(automation.key)
                            }}
                            onBlur={() => setNoted((now) => (now === automation.key ? null : now))}
                            onChange={(event) =>
                              onChange({ [automation.key]: event.target.checked })
                            }
                          />
                        </label>
                        <span
                          id={`${id}-note`}
                          role="tooltip"
                          className={`pointer-events-none absolute inset-x-2.5 top-full z-10 rounded-md border border-line-strong bg-canvas px-2.5 py-1.5 text-xs text-fg-muted shadow-lg ${
                            noted === automation.key ? '' : 'sr-only'
                          }`}
                        >
                          {automation.note}
                        </span>
                      </li>
                    )
                  },
                )}
              </ul>
            </section>
          ))}
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              onOpenSettings()
            }}
            className="mt-1 w-full rounded-md border-t border-line px-2.5 py-2 text-left text-xs text-accent hover:bg-raised/60 hover:text-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          >
            More options in Settings
          </button>
        </div>
      )}
    </div>
  )
}
