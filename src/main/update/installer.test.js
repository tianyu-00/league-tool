import { describe, expect, it, vi } from 'vitest'
import { canSelfUpdate, createInstaller } from './installer.js'

describe('which copies can update themselves', () => {
  const exe = 'C:\\Apps\\League Tool\\League Tool.exe'
  it('only an installed, packaged copy (it has an uninstaller next to it)', () => {
    const has = (path) => path.endsWith('Uninstall League Tool.exe')
    const yes = canSelfUpdate({ isPackaged: true, execPath: exe, exists: has })
    expect(yes).toBe(true)
    expect(canSelfUpdate({ isPackaged: false, execPath: exe, exists: has })).toBe(false)
    expect(canSelfUpdate({ isPackaged: true, execPath: exe, exists: () => false })).toBe(false)
  })
})

describe('the installer', () => {
  it('refuses to download when this copy cannot update itself', async () => {
    const installer = createInstaller({ isPackaged: false, execPath: 'x' })
    expect(installer.supported).toBe(false)
    await expect(installer.download(() => {})).rejects.toThrow()
  })

  it('downloads only after finding an update, passes progress on and installs silently', async () => {
    const listeners = {}
    const autoUpdater = {
      on: (name, fn) => (listeners[name] = fn),
      removeListener: vi.fn(),
      checkForUpdates: vi.fn(async () => ({ isUpdateAvailable: true })),
      downloadUpdate: vi.fn(async () => listeners['download-progress']({ percent: 50 })),
      quitAndInstall: vi.fn(),
    }
    const installer = createInstaller({
      isPackaged: true,
      execPath: 'C:\\Apps\\League Tool.exe',
      exists: () => true,
      autoUpdater,
    })
    const progress = vi.fn()
    await installer.download(progress)
    expect(progress).toHaveBeenCalledWith(50)
    expect(autoUpdater.autoDownload).toBe(false)
    installer.install()
    expect(autoUpdater.quitAndInstall).toHaveBeenCalledWith(true, true)
  })
})
