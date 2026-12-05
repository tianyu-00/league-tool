// Makes the app icon files from resources/icon.svg: resources/icon.png (the window) and
// build/icon.ico (the installer, the exe and the taskbar). Run with Electron, which draws the SVG:
//   node_modules/electron/dist/electron.exe scripts/make-icons.cjs
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

app.disableHardwareAcceleration()
// Closing the last drawing window must not end the program before the next size is drawn.
app.on('window-all-closed', () => {})
const root = path.join(__dirname, '..')
const svg = fs.readFileSync(path.join(root, 'resources', 'icon.svg'), 'utf8')
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]

async function render(size) {
  const win = new BrowserWindow({
    width: size,
    height: size,
    useContentSize: true,
    show: false,
    frame: false,
    transparent: true,
    webPreferences: { offscreen: false },
  })
  const page = `<!DOCTYPE html><html><body style="margin:0;background:transparent;overflow:hidden">${svg.replace(
    'width="256" height="256"',
    `width="${size}" height="${size}"`,
  )}</body></html>`
  const file = path.join(os.tmpdir(), `league-tool-icon-${size}.html`)
  fs.writeFileSync(file, page)
  await win.loadFile(file)
  await new Promise((resolve) => setTimeout(resolve, 300))
  const image = await win.webContents.capturePage()
  win.destroy()
  fs.rmSync(file, { force: true })
  return image.toPNG()
}

/** An .ico file holding these PNG pictures (each entry is a PNG, which Windows reads). */
function ico(pictures) {
  const head = Buffer.alloc(6)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(pictures.length, 4)
  let offset = 6 + 16 * pictures.length
  const entries = pictures.map(({ size, png }) => {
    const entry = Buffer.alloc(16)
    entry[0] = size === 256 ? 0 : size
    entry[1] = size === 256 ? 0 : size
    entry.writeUInt16LE(1, 4) // colour planes
    entry.writeUInt16LE(32, 6) // bits per pixel
    entry.writeUInt32LE(png.length, 8)
    entry.writeUInt32LE(offset, 12)
    offset += png.length
    return entry
  })
  return Buffer.concat([head, ...entries, ...pictures.map((p) => p.png)])
}

app.whenReady().then(async () => {
  const pictures = []
  for (const size of ICO_SIZES) pictures.push({ size, png: await render(size) })
  fs.mkdirSync(path.join(root, 'build'), { recursive: true })
  fs.writeFileSync(path.join(root, 'build', 'icon.ico'), ico(pictures))
  fs.writeFileSync(path.join(root, 'resources', 'icon.png'), await render(512))
  console.log('Icons written.')
  app.quit()
})
