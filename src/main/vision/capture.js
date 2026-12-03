/**
 * A picture of the display the game is on, taken with Electron's own screen capture (the same call
 * any screen-sharing app uses). Nothing is read from or written to the game itself, and only the
 * card areas of the picture are ever looked at; it is never stored or sent anywhere.
 *
 * It is the whole primary display rather than the game window because that is much faster:
 * capturing the window renders every open window first and took one to three seconds here, the
 * screen takes about half a second. The cost is that the game must be visible on that display
 * (borderless or windowed), and nothing may cover the cards.
 *
 * @typedef {Object} Frame
 * @property {import('@shared/vision/geometry.js').Bitmap} bitmap
 * @property {(region: import('@shared/vision/geometry.js').Region, scale?: number) => Buffer} cropPng
 *   A PNG of part of the picture, enlarged `scale` times (the text reader is more accurate on
 *   some characters at one size and some at another).
 */

/**
 * @param {{
 *   desktopCapturer: Pick<import('electron').DesktopCapturer, 'getSources'>,
 *   screen: Pick<import('electron').Screen, 'getPrimaryDisplay'>,
 * }} deps
 * @returns {() => Promise<Frame | null>}  Resolves to null while the display cannot be captured.
 */
export function createScreenCapture({ desktopCapturer, screen }) {
  return async function capture() {
    const display = screen.getPrimaryDisplay()
    const { width, height } = display.size
    const scale = display.scaleFactor || 1
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      // Real pixels: the card layout is measured on the game's own resolution.
      thumbnailSize: { width: Math.round(width * scale), height: Math.round(height * scale) },
      fetchWindowIcons: false,
    })
    const source = sources.find((s) => s.display_id === String(display.id)) ?? sources[0]
    const image = source?.thumbnail
    if (!image || image.isEmpty()) return null
    const size = image.getSize()
    return {
      bitmap: { data: image.toBitmap(), width: size.width, height: size.height, order: 'bgra' },
      cropPng: ({ left, top, width: w, height: h }, scale = 1) => {
        const part = image.crop({ x: left, y: top, width: w, height: h })
        return scale === 1
          ? part.toPNG()
          : part
              .resize({
                width: Math.round(w * scale),
                height: Math.round(h * scale),
                quality: 'best',
              })
              .toPNG()
      },
    }
  }
}
