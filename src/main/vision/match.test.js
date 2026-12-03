import { describe, expect, it } from 'vitest'
import { editDistance, expectedWidth, fitsWidth, matchAugment, normaliseName } from './match.js'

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

  it('ignores digits and letters the reader made up for the marks after a name', () => {
    const bees = [{ id: 3086, name: '小蜜蜂！！！' }, ...AUGMENTS]
    expect(matchAugment('小 蜜 蜂 1 1 !', bees)?.id).toBe(3086)
    expect(matchAugment('小蜜蜂', bees)?.id).toBe(3086)
  })

  it('tells two augments with the same letters apart by the marks that were read', () => {
    const twins = [
      { id: 3004, name: '罪恶快感！' },
      { id: 1322, name: '罪恶快感' },
    ]
    expect(matchAugment('罪 恶 快 感', twins)?.id).toBe(1322)
    expect(matchAugment('罪恶快感!', twins)?.id).toBe(3004)
    expect(matchAugment('罪恶快感', [...twins].reverse())?.id).toBe(1322)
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

describe('fitsWidth', () => {
  // Widths measured on the sample cards (1440p): 2 characters 50 to 53, 4 characters 105 to 109,
  // 7 characters 192; 邦！ (a character and a thin mark) about 33 to 40.
  it('rules out a name that has more characters than the text', () => {
    expect(fitsWidth('坚韧', 33)).toBe(false) // 邦！ read as 坚韧
    expect(fitsWidth('邦！', 33)).toBe(true)
    expect(fitsWidth('邦！', 52)).toBe(true) // a mark is allowed to take up a whole cell
  })

  it('accepts names at the widths they were measured at', () => {
    expect(fitsWidth('弹球', 51)).toBe(true)
    expect(fitsWidth('循环往复', 107)).toBe(true)
    expect(fitsWidth('海克斯科技龙魂', 192)).toBe(true)
    expect(fitsWidth('质变：黄金阶', 163)).toBe(true) // the colon takes a whole cell
    expect(fitsWidth('纯粹主义者 - 术师', 215)).toBe(true) // spaces and a hyphen between words
  })

  it('rules out a name that is much longer or shorter than the text', () => {
    expect(fitsWidth('弹球', 107)).toBe(false)
    expect(fitsWidth('循环往复', 51)).toBe(false)
  })

  it('does not rule anything out without a measurement, or for names with Latin letters', () => {
    expect(fitsWidth('弹球', NaN)).toBe(true)
    expect(expectedWidth("Cerberus's Gaze")).toBeNull()
    expect(fitsWidth('Pandora 2', 10)).toBe(true)
  })
})
