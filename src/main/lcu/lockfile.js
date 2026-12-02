import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

/** @typedef {import('./types.js').LcuCredentials} LcuCredentials */

/** Install directories checked when no override is configured. */
export const DEFAULT_INSTALL_DIRS = {
  win32: ['C:\\Riot Games\\League of Legends'],
  darwin: ['/Applications/League of Legends.app/Contents/LoL'],
}

const PROTOCOLS = new Set(['http', 'https'])

/**
 * @param {string} value
 * @returns {number | null}
 */
function toPort(value) {
  if (!/^\d+$/.test(value)) return null
  const port = Number(value)
  return port > 0 && port < 65536 ? port : null
}

/**
 * Parse lockfile contents: `name:pid:port:password:protocol`.
 *
 * @param {string} text
 * @returns {LcuCredentials | null} null when the contents are malformed.
 */
export function parseLockfile(text) {
  const parts = text.trim().split(':')
  if (parts.length !== 5) return null
  const [, pidText, portText, password, protocol] = parts
  const port = toPort(portText)
  if (!/^\d+$/.test(pidText) || port === null || !password || !PROTOCOLS.has(protocol)) {
    return null
  }
  return { pid: Number(pidText), port, password, protocol, source: 'lockfile' }
}

/**
 * Read one `--name=value` argument from a command line. The client quotes whole arguments
 * (`"--name=value with spaces"`); `--name="value"` and bare `--name=value` are also accepted.
 *
 * @param {string} commandLine
 * @param {string} name
 * @returns {string | null}
 */
function readArg(commandLine, name) {
  const match =
    commandLine.match(new RegExp(`"--${name}=([^"]*)"`)) ??
    commandLine.match(new RegExp(`--${name}=(?:"([^"]*)"|([^\\s"]*))`))
  const value = match && (match[1] ?? match[2])
  return value || null
}

/**
 * Parse the `LeagueClientUx` command line. The command line also carries Riot Client tokens:
 * never log it or include it in errors.
 *
 * @param {string} commandLine
 * @returns {{ credentials: LcuCredentials | null, installDir: string | null }}
 */
export function parseCommandLine(commandLine) {
  const port = toPort(readArg(commandLine, 'app-port') ?? '')
  const password = readArg(commandLine, 'remoting-auth-token')
  const pid = Number(readArg(commandLine, 'app-pid')) || 0
  const installDir = readArg(commandLine, 'install-directory')
  const credentials =
    port !== null && password ? { pid, port, password, protocol: 'https', source: 'process' } : null
  return { credentials, installDir }
}

/**
 * Read and parse `<installDir>/lockfile`.
 *
 * @param {string} installDir
 * @param {(path: string) => Promise<string>} [read]
 * @returns {Promise<LcuCredentials | null>} null when the file is missing, unreadable or malformed.
 */
export async function readLockfile(installDir, read = (path) => readFile(path, 'utf8')) {
  try {
    return parseLockfile(await read(join(installDir, 'lockfile')))
  } catch {
    return null
  }
}

/**
 * Whether a process with this pid exists. Signal 0 checks without affecting the process; EPERM
 * means it exists but belongs to another user.
 *
 * @param {number} pid
 */
export function isProcessAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return /** @type {NodeJS.ErrnoException} */ (error).code === 'EPERM'
  }
}

/**
 * Command line of the running `LeagueClientUx` process, or null if it is not running or the
 * command line cannot be read (e.g. the client runs elevated and this process does not).
 *
 * @returns {Promise<string | null>}
 */
export function getClientCommandLine() {
  let file
  let args
  if (process.platform === 'win32') {
    // -EncodedCommand (UTF-16LE base64) avoids quoting issues with the WQL filter.
    const script =
      'Get-CimInstance Win32_Process -Filter "Name=\'LeagueClientUx.exe\'" | ' +
      'Select-Object -First 1 -ExpandProperty CommandLine'
    file = 'powershell.exe'
    args = ['-NoProfile', '-NonInteractive', '-EncodedCommand']
    args.push(Buffer.from(script, 'utf16le').toString('base64'))
  } else if (process.platform === 'darwin') {
    file = 'ps'
    args = ['-A', '-ww', '-o', 'args=']
  } else {
    return Promise.resolve(null)
  }
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: 5000 }, (error, stdout) => {
      if (error) return resolve(null)
      const line = stdout.split(/\r?\n/).find((l) => l.includes('LeagueClientUx'))
      resolve(line ? line.trim() : null)
    })
  })
}

/**
 * Find LCU credentials. Order: lockfile in the override or default install dirs, then the
 * running client's command line (its install dir's lockfile first, then the arguments).
 *
 * @param {object} [options]
 * @param {string} [options.installDir] User-configured install directory.
 * @param {string[]} [options.defaultDirs]
 * @param {(installDir: string) => Promise<LcuCredentials | null>} [options.readLockfile]
 * @param {boolean} [options.useProcess] Fall back to the process lookup (~0.5 s on Windows).
 * @param {() => Promise<string | null>} [options.getCommandLine]
 * @param {(pid: number) => boolean} [options.isAlive] Used to skip stale lockfiles left by a crash.
 * @returns {Promise<LcuCredentials | null>}
 */
export async function findCredentials({
  installDir,
  defaultDirs = DEFAULT_INSTALL_DIRS[process.platform] ?? [],
  readLockfile: readDir = readLockfile,
  useProcess = true,
  getCommandLine = getClientCommandLine,
  isAlive = isProcessAlive,
} = {}) {
  /** @param {string} dir */
  const read = async (dir) => {
    const credentials = await readDir(dir)
    return credentials && (!credentials.pid || isAlive(credentials.pid)) ? credentials : null
  }

  const dirs = installDir ? [installDir, ...defaultDirs] : defaultDirs
  for (const dir of dirs) {
    const credentials = await read(dir)
    if (credentials) return credentials
  }
  if (!useProcess) return null

  const commandLine = await getCommandLine()
  if (!commandLine) return null
  const parsed = parseCommandLine(commandLine)
  if (parsed.installDir && !dirs.includes(parsed.installDir)) {
    const credentials = await read(parsed.installDir)
    if (credentials) return credentials
  }
  return parsed.credentials
}
