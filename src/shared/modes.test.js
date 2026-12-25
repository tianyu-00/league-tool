import { describe, expect, it } from 'vitest'
import { buildModeFor, opggPosition, parseBuildRequest } from './modes.js'

describe('buildModeFor', () => {
  it('knows the queues the automations work in, and their data', () => {
    expect(buildModeFor(2400)).toMatchObject({
      key: 'mayhem',
      opgg: 'aram',
      gameMode: 'KIWI',
      runes: false,
    })
    expect(buildModeFor(3270)?.key).toBe('mayhem') // a custom Mayhem game too
    // Arena has a build but no spells or runes.
    expect(buildModeFor(1700)).toMatchObject({
      key: 'arena',
      opgg: 'arena',
      gameMode: 'CHERRY',
      mapId: 30,
      runes: false,
      spells: false,
    })
    expect(buildModeFor(1750)?.key).toBe('arena') // Arena 3x6
    expect(buildModeFor(450)).toMatchObject({
      key: 'aram',
      gameMode: 'ARAM',
      mapId: 12,
      runes: true,
    })
    expect(buildModeFor(420)).toMatchObject({
      key: 'rift',
      opgg: 'ranked',
      mapId: 11,
      positional: true,
    })
    for (const queue of [400, 430, 440, 490, 700, 3100])
      expect(buildModeFor(queue)?.key).toBe('rift')
    expect(buildModeFor(900)).toMatchObject({
      key: 'urf',
      opgg: 'urf',
      mapId: 11,
      positional: false,
    })
  })

  it('gives nothing for a queue it does not know, or no queue', () => {
    expect(buildModeFor(1090)).toBeNull() // TFT
    expect(buildModeFor(0)).toBeNull()
    expect(buildModeFor(null)).toBeNull()
    expect(buildModeFor(undefined)).toBeNull()
  })

  it('only Summoner’s Rift depends on the role, and only Mayhem has no runes', () => {
    expect(buildModeFor(420)?.positional).toBe(true)
    expect(buildModeFor(450)?.positional).toBe(false)
    expect(buildModeFor(2400)?.runes).toBe(false)
    expect(buildModeFor(450)?.runes).toBe(true)
  })
})

describe('opggPosition', () => {
  it('maps the client’s roles to OP.GG’s', () => {
    expect(opggPosition('utility')).toBe('support')
    expect(opggPosition('bottom')).toBe('adc')
    expect(opggPosition('middle')).toBe('mid')
    expect(opggPosition('TOP')).toBe('top')
    expect(opggPosition('jungle')).toBe('jungle')
  })
  it('is null when there is no role', () => {
    expect(opggPosition('')).toBeNull()
    expect(opggPosition(null)).toBeNull()
    expect(opggPosition('NONE')).toBeNull()
  })
})

describe('parseBuildRequest', () => {
  it('takes a mode with the data of its own, and a role only for Summoner’s Rift', () => {
    expect(parseBuildRequest('aram', null)).toMatchObject({ mode: { key: 'aram' }, position: null })
    expect(parseBuildRequest('urf', undefined)?.mode.key).toBe('urf')
    expect(parseBuildRequest('rift', 'utility')).toMatchObject({
      mode: { key: 'rift' },
      position: 'support',
    })
    expect(parseBuildRequest('rift', 'adc')?.position).toBe('adc')
    expect(parseBuildRequest('rift', '')?.position).toBeNull()
  })

  it('refuses Mayhem (it has its own call), unknown modes and roles that do not fit', () => {
    expect(parseBuildRequest('mayhem', null)).toBeNull()
    expect(parseBuildRequest('arena', null)).toBeNull()
    expect(parseBuildRequest(7, null)).toBeNull()
    expect(parseBuildRequest('aram', 'top')).toBeNull() // no roles in ARAM
    expect(parseBuildRequest('rift', '../x')).toBeNull()
    expect(parseBuildRequest('rift', 5)).toBeNull()
  })
})
