import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createRequire } from 'node:module'

/**
 * Downloads and installs a new version of the app, for a copy that was set up with the installer.
 * electron-updater reads `latest.yml` from the repository's latest release and checks the
 * installer's SHA-512 against it. Nothing is downloaded until `download()` is called, and nothing
 * is installed until `install()` is.
 *
 * @typedef {Object} Installer
 * @property {boolean} supported  This copy can update itself (installed, not portable or dev).
 * @property {(onProgress: (percent: number) => void) => Promise<void>} download
 * @property {() => void} install  Closes the app, runs the installer and starts the new version.
 */

/**
 * Only a copy made by the installer can be updated in place: it has an uninstaller next to the
 * program. The portable zip and a development run keep the link to the release page.
 *
 * @param {{ isPackaged: boolean, execPath: string, exists?: (path: string) => boolean }} env
 */
export function canSelfUpdate({ isPackaged, execPath, exists = existsSync }) {
  if (!isPackaged) return false
  const dir = dirname(execPath)
  return exists(join(dir, 'Uninstall League Tool.exe'))
}

/**
 * @param {{
 *   isPackaged: boolean,
 *   execPath: string,
 *   autoUpdater?: any,
 *   exists?: (path: string) => boolean,
 *   debug?: (message: string, data?: unknown) => void,
 * }} deps
 * @returns {Installer}
 */
export function createInstaller({ isPackaged, execPath, autoUpdater, exists, debug = () => {} }) {
  if (!canSelfUpdate({ isPackaged, execPath, exists })) {
    return {
      supported: false,
      download: async () => {
        throw new Error('This copy cannot update itself.')
      },
      install: () => {},
    }
  }
  // electron-updater is a CommonJS package: loaded here, only when it is needed.
  const updater = autoUpdater ?? createRequire(import.meta.url)('electron-updater').autoUpdater
  updater.autoDownload = false
  updater.autoInstallOnAppQuit = false
  updater.allowPrerelease = false
  updater.allowDowngrade = false
  updater.logger = null

  return {
    supported: true,
    async download(onProgress) {
      const off = (/** @type {{ percent?: number }} */ info) => onProgress(info.percent ?? 0)
      updater.on('download-progress', off)
      try {
        debug('Update: asking for the installer')
        const result = await updater.checkForUpdates()
        if (!result?.isUpdateAvailable)
          throw new Error('No installer is published for this version.')
        await updater.downloadUpdate()
        debug('Update: installer downloaded')
      } finally {
        updater.removeListener('download-progress', off)
      }
    },
    install() {
      // isSilent: no wizard; isForceRunAfter: the app starts again once it is installed.
      updater.quitAndInstall(true, true)
    },
  }
}
