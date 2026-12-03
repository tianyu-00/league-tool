/**
 * A picture of the League game window, taken with Electron's own screen capture (the same call
 * any screen-sharing app uses). Nothing is read from or written to the game itself.
 *
 * @typedef {Object} Frame
 * @property {import('./geometry.js').Bitmap} bitmap
 * @property {(region: import('./geometry.js').Region) => Buffer} cropPng  A PNG of part of the picture.
 */

/** The game window's title; the client's own window is just "League of Legends". */
const GAME_WINDOW = /^League of Legends \(TM\) Client$/i

/**
 * @param {Pick<import('electron').DesktopCapturer, 'getSources'>} desktopCapturer
 * @returns {() => Promise<Frame | null>}  Resolves to null while the game window cannot be
 *   captured (not open, minimised).
 */
export function createWindowCapture(desktopCapturer) {
  return async function capture() {
    const sources = await desktopCapturer.getSources({
      types: ['window'],
      thumbnailSize: { width: 2560, height: 1440 },
      fetchWindowIcons: false,
    })
    const source = sources.find((s) => GAME_WINDOW.test(s.name))
    const image = source?.thumbnail
    if (!image || image.isEmpty()) return null
    const { width, height } = image.getSize()
    return {
      bitmap: { data: image.toBitmap(), width, height, order: 'bgra' },
      cropPng: ({ left, top, width, height }) =>
        image.crop({ x: left, y: top, width, height }).toPNG(),
    }
  }
}
