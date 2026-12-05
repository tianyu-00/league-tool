// The text of one version's release: its entry in CHANGELOG.md, without the heading.
//   node scripts/release-notes.mjs 0.28.0 > release-notes.md
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

/**
 * @param {string} changelog  The contents of CHANGELOG.md.
 * @param {string} version  e.g. `0.28.0` (a leading `v` is ignored).
 * @returns {string | null}  The entry's text, trimmed; null when there is no entry or it is empty.
 */
export function releaseNotes(changelog, version) {
  const wanted = version.replace(/^v/, '')
  const lines = changelog.split(/\r?\n/)
  const heading = (/** @type {string} */ line) => /^## \[/.test(line)
  const start = lines.findIndex((line) => heading(line) && line.startsWith(`## [${wanted}]`))
  if (start === -1) return null
  let end = lines.findIndex((line, i) => i > start && heading(line))
  if (end === -1) end = lines.length
  const text = lines
    .slice(start + 1, end)
    .join('\n')
    .trim()
  return text === '' ? null : text
}

// Run as a script: print the notes, or stop with a message when there are none.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const version = process.argv[2]
  if (!version) {
    console.error('Usage: node scripts/release-notes.mjs <version>')
    process.exit(2)
  }
  const notes = releaseNotes(readFileSync('CHANGELOG.md', 'utf8'), version)
  if (!notes) {
    console.error(`CHANGELOG.md has no entry for ${version}. Add one before publishing.`)
    process.exit(1)
  }
  process.stdout.write(`${notes}\n`)
}
