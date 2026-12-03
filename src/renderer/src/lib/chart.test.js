import { describe, expect, it } from 'vitest'
import { labelsFit, minuteTicks, nearestIndex, niceAxis } from './chart.js'

describe('chart maths', () => {
  it('draws an axis to a round number at or above the data', () => {
    expect(niceAxis(8144)).toEqual({ max: 10000, ticks: [0, 2500, 5000, 7500, 10000] })
    expect(niceAxis(13).ticks.at(-1)).toBeGreaterThanOrEqual(13)
    expect(niceAxis(5)).toEqual({ max: 6, ticks: [0, 2, 4, 6] })
    expect(niceAxis(0)).toEqual({ max: 1, ticks: [0, 1] })
    expect(niceAxis(NaN).ticks).toEqual([0, 1])
  })

  it('keeps the minute ticks few for a long game', () => {
    expect(minuteTicks(497)).toEqual([0, 120, 240, 360, 480]) // every 2 minutes, not 9 labels
    expect(minuteTicks(40 * 60).length).toBeLessThanOrEqual(9)
    expect(minuteTicks(40 * 60)[0]).toBe(0)
  })

  it('finds the point nearest a time', () => {
    const times = [0, 60, 120, 497]
    expect(nearestIndex(times, 10)).toBe(0)
    expect(nearestIndex(times, 95)).toBe(2)
    expect(nearestIndex(times, 400)).toBe(3)
  })

  it('knows when end labels would touch', () => {
    expect(labelsFit([10, 40, 70], 14)).toBe(true)
    expect(labelsFit([70, 10, 18], 14)).toBe(false)
    expect(labelsFit([5], 14)).toBe(true)
  })
})
