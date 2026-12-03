/**
 * A titled card.
 *
 * @param {{
 *   title: string,
 *   note?: import('react').ReactNode,
 *   children: import('react').ReactNode,
 *   className?: string,
 * }} props  note: small text on the right of the title.
 */
export default function Panel({ title, note, children, className = '' }) {
  return (
    <section className={`space-y-3 rounded-lg border border-line bg-surface p-4 ${className}`}>
      <h2 className="flex items-baseline justify-between gap-3 text-xs font-medium tracking-wide text-fg-subtle uppercase">
        {title}
        {note && <span className="tracking-normal normal-case">{note}</span>}
      </h2>
      {children}
    </section>
  )
}
