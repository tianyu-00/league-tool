import { describe, expect, it } from 'vitest'
import {
  cardCentres,
  countCards,
  nameSignature,
  signatureChanged,
  textWidth,
  titleRegion,
} from './geometry.js'
import { makeScreen } from '../../main/vision/test-frames.js'

describe('countCards', () => {
  it.each([1, 2, 3, 4, 5])('counts %i cards', (cards) => {
    expect(countCards(makeScreen({ cards }))).toBe(cards)
  })

  it('sees no cards in the game alone', () => {
    expect(countCards(makeScreen({ cards: 0 }))).toBe(0)
  })

  it('does not take a bright flat patch for a card', () => {
    const screen = makeScreen({ cards: 0 })
    // Bright, but not the flat dark panel inside: a spell effect over the centre of the screen.
    for (let y = 264; y < 270; y++) {
      for (let x = 1100; x < 1500; x++) {
        const i = (y * screen.width + x) * 4
        screen.data[i] = screen.data[i + 1] = screen.data[i + 2] = 250
      }
    }
    expect(countCards(screen)).toBe(0)
  })

  /** Paints a busy, bright patch over the cards, as a tooltip does. */
  function cover(screen, y0, y1) {
    for (let y = y0; y < y1; y++) {
      for (let x = 600; x < 1960; x++) {
        const i = (y * screen.width + x) * 4
        const v = 60 + ((x * 7 + y * 13) % 140)
        screen.data[i] = screen.data[i + 1] = screen.data[i + 2] = v
      }
    }
  }

  it('still sees the cards when a tooltip covers the lower part of them', () => {
    const screen = makeScreen({ cards: 3 })
    cover(screen, 600, 1000) // hovering a card: the description tooltip over its lower half
    expect(countCards(screen)).toBe(3)
  })

  it('does not see cards when the middle and lower parts are both covered', () => {
    const screen = makeScreen({ cards: 3 })
    cover(screen, 500, 1000)
    expect(countCards(screen)).toBe(0)
  })

  it('follows other window sizes, and reads either channel order', () => {
    expect(countCards(makeScreen({ cards: 3, width: 1920, height: 1080 }))).toBe(3)
    expect(countCards(makeScreen({ cards: 4, width: 2560, height: 1600 }))).toBe(4)
    expect(countCards(makeScreen({ cards: 3, order: 'bgra' }))).toBe(3)
  })

  it('ignores a window too small to read', () => {
    expect(countCards({ data: new Uint8Array(16), width: 2, height: 2 })).toBe(0)
  })
})

describe('layout', () => {
  it('centres the cards on the window and scales with its height', () => {
    expect(cardCentres(2560, 1440, 3)).toEqual([790, 1280, 1770])
    expect(cardCentres(2560, 1440, 4)).toEqual([545, 1035, 1525, 2015])
    expect(cardCentres(1920, 1080, 3)).toEqual([593, 960, 1328])
    expect(titleRegion(2560, 1440, 1280)).toEqual({ left: 1110, top: 565, width: 340, height: 55 })
  })
})

describe('nameSignature', () => {
  it('tells a different offer from the same one', () => {
    const a = nameSignature(makeScreen({ cards: 3, seed: 1 }), 3)
    expect(signatureChanged(a, nameSignature(makeScreen({ cards: 3, seed: 1 }), 3))).toBe(false)
    expect(signatureChanged(a, nameSignature(makeScreen({ cards: 3, seed: 2 }), 3))).toBe(true)
    expect(signatureChanged(a, nameSignature(makeScreen({ cards: 4, seed: 1 }), 4))).toBe(true)
  })
})

describe('textWidth', () => {
  /** A name strip with a bright run of the given width and a sparkle off to the side. */
  function withText(run, sparkle) {
    const screen = makeScreen({ cards: 3 })
    const centre = 1280
    const paint = (x0, x1) => {
      for (let y = 580; y < 606; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * screen.width + x) * 4
          screen.data[i] = screen.data[i + 1] = screen.data[i + 2] = 240
        }
      }
    }
    // The cards are dark behind the name: clear the strip first.
    for (let y = 565; y < 620; y++) {
      for (let x = 1110; x < 1450; x++) {
        const i = (y * screen.width + x) * 4
        screen.data[i] = screen.data[i + 1] = screen.data[i + 2] = 14
      }
    }
    paint(Math.round(centre - run / 2), Math.round(centre + run / 2))
    if (sparkle) paint(1440, 1446)
    return { screen, region: titleRegion(screen.width, screen.height, centre) }
  }

  it('measures the name, in 1440p pixels', () => {
    const { screen, region } = withText(106)
    expect(textWidth(screen, region)).toBeCloseTo(106, -1)
    const empty = makeScreen({ cards: 0, width: 1920, height: 1080 })
    expect(textWidth(empty, titleRegion(1920, 1080, 960))).toBe(0) // no text there
  })

  it('leaves out a sparkle set apart from the name', () => {
    const { screen, region } = withText(106, true)
    expect(textWidth(screen, region)).toBeCloseTo(106, -1)
  })
})

describe('the Arena layout', () => {
  // Measured on a real Arena 3x6 screen (2560x1440): the cards' centres are 806, 1279 and 1751 and
  // the name is on rows 563-588, with the card's tag box right below it from row 603. The Mayhem
  // strip (565-620) takes in that tag and reads garbage there.
  it('has cards 473 px apart, and a name strip that holds the name and not the tag below it', () => {
    const centres = cardCentres(2560, 1440, 3, 'arena')
    expect(centres[1]).toBe(1280)
    expect(Math.abs(centres[0] - 806)).toBeLessThanOrEqual(3)
    expect(Math.abs(centres[2] - 1751)).toBeLessThanOrEqual(3)
    const strip = titleRegion(2560, 1440, centres[1], 'arena')
    expect(strip.top).toBeLessThanOrEqual(563)
    expect(strip.top + strip.height).toBeGreaterThanOrEqual(589)
    expect(strip.top + strip.height).toBeLessThan(603)
    // A name of twelve characters (334 px wide) fits across.
    expect(strip.width).toBeGreaterThanOrEqual(340)
    // The default is still Mayhem's layout.
    expect(cardCentres(2560, 1440, 3)).toEqual([790, 1280, 1770])
  })
})
