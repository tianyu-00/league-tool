import { describe, expect, it } from 'vitest'
import { appendEntries, clockTime, entriesToText, entryToText, filterEntries } from './log.js'

const entry = (id, source, level, message, data) => ({
  id,
  at: new Date(2026, 11, 5, 14, 3, 7, 42).getTime(),
  source,
  level,
  message,
  ...(data === undefined ? {} : { data }),
})

const ENTRIES = [
  entry(1, 'lcu', 'info', 'GET /lol-gameflow/v1/gameflow-phase -> 200', { response: 'Lobby' }),
  entry(2, 'lcu-event', 'info', 'Update /lol-champ-select/v1/session', { championId: 103 }),
  entry(3, 'auto', 'info', 'Honor: the ballot is open', { votes: 2 }),
  entry(4, 'remote', 'warn', 'GET https://api.github.com/x failed', { error: 'could not connect' }),
  entry(5, 'lcu', 'error', 'POST /x -> 500'),
]

describe('filterEntries', () => {
  it('keeps everything with no filter, and picks sources (none chosen means all)', () => {
    expect(filterEntries(ENTRIES, {})).toHaveLength(5)
    expect(filterEntries(ENTRIES, { sources: new Set() })).toHaveLength(5)
    expect(filterEntries(ENTRIES, { sources: new Set(['lcu']) }).map((e) => e.id)).toEqual([1, 5])
    expect(filterEntries(ENTRIES, { sources: new Set(['lcu', 'auto']) }).map((e) => e.id)).toEqual([
      1, 3, 5,
    ])
  })

  it('filters by level: warnings and errors, or errors only', () => {
    expect(filterEntries(ENTRIES, { level: 'warn' }).map((e) => e.id)).toEqual([4, 5])
    expect(filterEntries(ENTRIES, { level: 'error' }).map((e) => e.id)).toEqual([5])
  })

  it('searches the message and the data, in any case', () => {
    expect(filterEntries(ENTRIES, { text: 'HONOR' }).map((e) => e.id)).toEqual([3])
    expect(filterEntries(ENTRIES, { text: 'could not connect' }).map((e) => e.id)).toEqual([4]) // data
    expect(filterEntries(ENTRIES, { text: '103' }).map((e) => e.id)).toEqual([2])
    expect(filterEntries(ENTRIES, { text: '  ' })).toHaveLength(5) // blank: no search
    expect(filterEntries(ENTRIES, { text: 'nothing like this' })).toEqual([])
  })

  it('combines the filters', () => {
    const out = filterEntries(ENTRIES, { sources: new Set(['lcu']), level: 'error', text: 'post' })
    expect(out.map((e) => e.id)).toEqual([5])
  })
})

describe('text for the entries', () => {
  it('writes the local time as hours, minutes, seconds and milliseconds', () => {
    expect(clockTime(new Date(2026, 11, 5, 4, 5, 6, 7).getTime())).toBe('04:05:06.007')
  })

  it('writes an entry on one line, with its data indented below', () => {
    expect(entryToText(ENTRIES[4])).toBe('14:03:07.042  Client      error POST /x -> 500')
    expect(entryToText(ENTRIES[2])).toBe(
      '14:03:07.042  Automations info  Honor: the ballot is open\n    {\n      "votes": 2\n    }',
    )
    expect(entriesToText(ENTRIES.slice(3))).toContain('\n14:03:07.042  Client      error POST /x')
  })
})

describe('appendEntries', () => {
  it('adds a batch and keeps only the newest', () => {
    const a = [entry(1, 'app', 'info', 'a')]
    const b = [entry(2, 'app', 'info', 'b'), entry(3, 'app', 'info', 'c')]
    expect(appendEntries(a, b).map((e) => e.id)).toEqual([1, 2, 3])
    expect(appendEntries(a, b, 2).map((e) => e.id)).toEqual([2, 3])
    expect(appendEntries([], b)).toBe(b)
  })
})
