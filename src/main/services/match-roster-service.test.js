import { describe, expect, it } from 'vitest'
import { createMatchRosterService } from './match-roster-service.js'

const csPlayer = (cellId, team, over = {}) => ({
  cellId,
  team,
  kind: 'player',
  isMe: false,
  championId: 10 + cellId,
  position: null,
  puuid: `p${cellId}`,
  gameName: `Name${cellId}`,
  tagLine: 'EUW',
  ...over,
})
const HIDDEN = { kind: 'hidden', puuid: null, gameName: null, tagLine: null, championId: null }
const CS = {
  active: true,
  queueId: 2400,
  mayhem: true,
  championId: 10,
  phase: 'BAN_PICK',
  players: [
    csPlayer(0, 'mine', { isMe: true }),
    csPlayer(1, 'mine'),
    csPlayer(5, 'theirs', HIDDEN),
  ],
}
const rosterPlayer = (team, gameName, over = {}) => ({
  team,
  kind: 'player',
  isMe: false,
  championId: 1,
  position: null,
  puuid: gameName ? `puuid-${gameName}` : null,
  gameName,
  tagLine: gameName ? 'EUW' : null,
  ...over,
})
const SUMMARY = (over = {}) => ({
  gameId: 7,
  mode: 'KIWI',
  queueType: 'KIWI',
  players: [rosterPlayer('mine', 'Me', { isMe: true }), rosterPlayer('theirs', 'Foe')],
  ...over,
})

function setup(initial = {}) {
  let cs = {
    active: false,
    queueId: null,
    mayhem: false,
    championId: null,
    phase: null,
    players: [],
    ...initial,
  }
  let pg = { status: 'none', summary: null, seq: 0 }
  const csListeners = []
  const pgListeners = []
  const service = createMatchRosterService({
    champSelect: { get: () => cs, onChange: (fn) => (csListeners.push(fn), () => {}) },
    postGame: { get: () => pg, onChange: (fn) => (pgListeners.push(fn), () => {}) },
  })
  return {
    service,
    champSelect(next) {
      cs = { ...cs, ...next }
      for (const fn of csListeners) fn(cs)
    },
    postGame(next) {
      pg = { ...pg, ...next }
      for (const fn of pgListeners) fn(pg)
    },
  }
}

describe('the match roster', () => {
  it('is empty until a champion select, then follows it', () => {
    const t = setup()
    expect(t.service.get()).toMatchObject({ source: 'none', players: [] })
    t.champSelect(CS)
    expect(t.service.get()).toMatchObject({ source: 'champ-select', queueId: 2400 })
    expect(t.service.get().players.map((p) => [p.team, p.kind, p.isMe])).toEqual([
      ['mine', 'player', true],
      ['mine', 'player', false],
      ['theirs', 'hidden', false],
    ])
    // it is the shared shape, without the champion select's own cell numbers
    expect(t.service.get().players[0]).not.toHaveProperty('cellId')
  })

  it('stays after the champion select ends, through the game', () => {
    const t = setup()
    t.champSelect(CS)
    t.champSelect({ active: false, players: [] }) // the client leaves the champion select
    expect(t.service.get()).toMatchObject({ source: 'champ-select' })
    expect(t.service.get().players).toHaveLength(3)
  })

  it('is replaced by both teams of the finished game, keeping the queue', () => {
    const t = setup()
    t.champSelect(CS)
    t.champSelect({ active: false, players: [] })
    t.postGame({ status: 'ready', seq: 1, summary: SUMMARY() })
    expect(t.service.get()).toMatchObject({ source: 'after', queueId: 2400 })
    expect(t.service.get().players.map((p) => p.gameName)).toEqual(['Me', 'Foe'])
  })

  it('starts over at the next champion select', () => {
    const t = setup()
    t.postGame({ status: 'ready', seq: 1, summary: SUMMARY() })
    t.champSelect({ ...CS, queueId: 450, players: [csPlayer(0, 'mine', { isMe: true })] })
    expect(t.service.get()).toMatchObject({ source: 'champ-select', queueId: 450 })
    expect(t.service.get().players).toHaveLength(1)
  })

  it('works out the queue of a game seen only afterwards, and takes each game once', () => {
    const t = setup()
    t.postGame({ status: 'ready', seq: 1, summary: SUMMARY() })
    expect(t.service.get().queueId).toBe(2400) // from the mode
    t.postGame({ status: 'ready', seq: 1, summary: SUMMARY({ players: [] }) }) // same game again
    expect(t.service.get().players).toHaveLength(2)
    const record = setup()
    record.postGame({
      status: 'ready',
      seq: 1,
      summary: SUMMARY({ queueType: '3100', mode: 'CLASSIC' }),
    })
    expect(record.service.get().queueId).toBe(3100)
  })

  it('ignores a summary that is still loading or failed', () => {
    const t = setup()
    t.postGame({ status: 'loading', seq: 0, summary: null })
    t.postGame({ status: 'failed', seq: 0, summary: null })
    expect(t.service.get().source).toBe('none')
  })
})
