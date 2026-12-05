import { describe, expect, it } from 'vitest'
import { releaseNotes } from './release-notes.mjs'

const CHANGELOG = `# Changelog

## [Unreleased]

## [0.28.0] - 2026-12-06

### Added

- A thing.
  Over two lines.

## [0.27.1] - 2026-12-05

### Changed

- Another thing.

## [0.10.0] - 2026-11-01

- Old.
`

describe('release notes', () => {
  it('takes one version’s entry, without its heading and without the next version’s', () => {
    expect(releaseNotes(CHANGELOG, '0.28.0')).toBe('### Added\n\n- A thing.\n  Over two lines.')
    expect(releaseNotes(CHANGELOG, '0.27.1')).toBe('### Changed\n\n- Another thing.')
    expect(releaseNotes(CHANGELOG, '0.10.0')).toBe('- Old.') // the last entry runs to the end
  })

  it('ignores a leading v, and does not match a longer version by its start', () => {
    expect(releaseNotes(CHANGELOG, 'v0.27.1')).toBe('### Changed\n\n- Another thing.')
    expect(releaseNotes(CHANGELOG, '0.1')).toBeNull()
    expect(releaseNotes(CHANGELOG, '0.2')).toBeNull()
  })

  it('says null when there is no entry, or it is empty', () => {
    expect(releaseNotes(CHANGELOG, '9.9.9')).toBeNull()
    expect(releaseNotes(CHANGELOG, 'Unreleased')).toBeNull() // empty
  })

  it('reads Windows line endings', () => {
    expect(releaseNotes(CHANGELOG.replace(/\n/g, '\r\n'), '0.27.1')).toBe(
      '### Changed\n\n- Another thing.',
    )
  })
})
