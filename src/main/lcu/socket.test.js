import { describe, expect, it } from 'vitest'
import { parseEventFrame } from './socket.js'

const frame = (value) => JSON.stringify(value)

describe('parseEventFrame', () => {
  it('parses a JSON API event', () => {
    const text = frame([
      8,
      'OnJsonApiEvent',
      { uri: '/lol-gameflow/v1/gameflow-phase', eventType: 'Update', data: 'Lobby' },
    ])
    expect(parseEventFrame(text)).toEqual({
      uri: '/lol-gameflow/v1/gameflow-phase',
      eventType: 'Update',
      data: 'Lobby',
    })
  })

  it('normalises missing data to null', () => {
    const text = frame([8, 'OnJsonApiEvent', { uri: '/lol-lobby/v2/lobby', eventType: 'Delete' }])
    expect(parseEventFrame(text)?.data).toBeNull()
  })

  it.each([
    ['invalid JSON', '[8, "OnJsonApiEvent", {'],
    ['welcome frame', frame([0, '53b92393', 1, 'server'])],
    ['non-array', frame({ uri: '/x', eventType: 'Update' })],
    ['other topic', frame([8, 'OnServiceProxy', { uri: '/x', eventType: 'Update' }])],
    ['missing payload', frame([8, 'OnJsonApiEvent'])],
    ['missing uri', frame([8, 'OnJsonApiEvent', { eventType: 'Update', data: 1 }])],
    ['unknown eventType', frame([8, 'OnJsonApiEvent', { uri: '/x', eventType: 'Poke' }])],
  ])('ignores %s', (_, text) => {
    expect(parseEventFrame(text)).toBeNull()
  })
})
