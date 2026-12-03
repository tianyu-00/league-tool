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
    expect(titleRegion(2560, 1440, 1280)).toEqual({ left: 1090, top: 568, width: 380, height: 50 })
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
    for (let y = 568; y < 618; y++) {
      for (let x = 1090; x < 1470; x++) {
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
