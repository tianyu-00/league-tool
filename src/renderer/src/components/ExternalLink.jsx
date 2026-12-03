/**
 * A link that opens in the user's browser: the main process turns `target="_blank"` into
 * `shell.openExternal` and never lets the app window navigate.
 *
 * @param {{ href: string, children: import('react').ReactNode, className?: string }} props
 */
export default function ExternalLink({ href, children, className = '' }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={`text-accent hover:text-accent-hover hover:underline focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none ${className}`}
    >
      {children}
    </a>
  )
}
