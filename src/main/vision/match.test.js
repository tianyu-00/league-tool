import { describe, expect, it } from 'vitest'
import { editDistance, matchAugment, normaliseName } from './match.js'

const AUGMENTS = [
  { id: 1, name: '拯救' },
  { id: 2, name: '鞭挞' },
  { id: 3, name: '鞭打' },
  { id: 4, name: '海克斯科技龙魂' },
  { id: 5, name: '炼狱龙魂' },
  { id: 6, name: '质变：黄金阶' },
  { id: 7, name: "Cerberus's Gaze" },
]

describe('matchAugment', () => {
  it('matches the exact name, ignoring marks around it', () => {
    expect(matchAugment('|拯救', AUGMENTS)?.id).toBe(1)
    expect(matchAugment('质变黄金阶', AUGMENTS)?.id).toBe(6) // the colon is not read
    expect(matchAugment('cerberus gaze', AUGMENTS)?.id).toBe(7)
  })

  it('accepts a long name with one wrong character, when it is clearly the closest', () => {
    expect(matchAugment('海克斯科技龙再', AUGMENTS)?.id).toBe(4)
    expect(matchAugment('炼狱龙再', AUGMENTS)?.id).toBe(5)
  })

  it('refuses a short name with a wrong character that fits two augments equally', () => {
    // 鞭挞 and 鞭打 are both one character away from 鞭术.
    expect(matchAugment('鞭术', AUGMENTS)).toBeNull()
  })

  it('accepts one wrong character in a short name when only one augment is that close', () => {
    expect(
      matchAugment(
        '鞭术',
        AUGMENTS.filter((a) => a.id !== 3),
      )?.id,
    ).toBe(2)
  })

  it('needs an exact reading for a one-character name, so garbled text is not taken for it', () => {
    const short = [{ id: 9, name: '邦！' }, ...AUGMENTS]
    expect(matchAugment('邦', short)?.id).toBe(9)
    expect(matchAugment('那', short)).toBeNull()
    expect(matchAugment('邦那', short)).toBeNull()
  })

  it('refuses text that is nothing like any augment, or empty', () => {
    expect(matchAugment('甘拓大师', AUGMENTS)).toBeNull()
    expect(matchAugment('|  ', AUGMENTS)).toBeNull()
    expect(matchAugment('', AUGMENTS)).toBeNull()
  })
})

describe('helpers', () => {
  it('normalises and measures', () => {
    expect(normaliseName(' |质变：黄金阶. ')).toBe('质变黄金阶')
    expect(editDistance('鞭挞', '鞭术')).toBe(1)
    expect(editDistance('', 'abc')).toBe(3)
  })
})
