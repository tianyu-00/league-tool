import { describe, expect, it } from 'vitest'
import { AUTOMATION_GROUPS, AUTOMATIONS, enabledCount } from './automations.js'

describe('automations', () => {
  it('counts the ones that are on, and copes with no settings yet', () => {
    expect(enabledCount(null)).toBe(0)
    expect(enabledCount({})).toBe(0)
    expect(enabledCount({ autoAcceptMatch: true })).toBe(1)
    expect(
      enabledCount({
        autoAcceptMatch: true,
        mayhemAutoItems: true,
        mayhemAutoSpells: true,
        autoRunes: true,
        augmentRecognition: true,
        itemAdvice: true,
        autoHonor: true,
        autoPlayAgain: true,
        autoStartMatch: true,
      }),
    ).toBe(9)
    // a setting that is not an automation does not count
    expect(enabledCount({ postGameAutoOpen: true, itemSetDiversify: true })).toBe(0)
  })

  it('lists each automation once, with a label and a note', () => {
    expect(new Set(AUTOMATIONS.map((a) => a.key)).size).toBe(AUTOMATIONS.length)
    for (const a of AUTOMATIONS) expect(a.label && a.note).toBeTruthy()
  })

  it('puts each automation in a group, with the groups in the order the list goes', () => {
    for (const a of AUTOMATIONS) expect(AUTOMATION_GROUPS).toContain(a.group)
    const order = AUTOMATIONS.map((a) => AUTOMATION_GROUPS.indexOf(a.group))
    expect(order).toEqual([...order].sort((x, y) => x - y)) // so the panel can print a heading per run
  })
})
