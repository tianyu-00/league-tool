import { describe, expect, it, vi } from 'vitest'
import { findCredentials as find, parseCommandLine, parseLockfile } from './lockfile.js'

const LOCKFILE = 'LeagueClient:23964:64689:abcDEF123_-xyz:https'

// Shape taken from a live client, tokens replaced.
const COMMAND_LINE =
  '"C:/Riot Games/League of Legends/LeagueClientUx.exe" "--riotclient-auth-token=rcTOKEN" ' +
  '"--riotclient-app-port=64292" "--region=EUW" "--remoting-auth-token=lcuTOKEN" ' +
  '"--app-port=64689" "--install-directory=C:\\Riot Games\\League of Legends" ' +
  '"--app-name=LeagueClient" "--app-pid=23964"'

describe('parseLockfile', () => {
  it('parses a valid lockfile', () => {
    expect(parseLockfile(LOCKFILE)).toEqual({
      pid: 23964,
      port: 64689,
      password: 'abcDEF123_-xyz',
      protocol: 'https',
      source: 'lockfile',
    })
  })

  it('tolerates trailing newlines', () => {
    expect(parseLockfile(`${LOCKFILE}\n`)?.port).toBe(64689)
    expect(parseLockfile(`${LOCKFILE}\r\n`)?.protocol).toBe('https')
  })

  it.each([
    ['empty', ''],
    ['too few parts', 'LeagueClient:1:2:pw'],
    ['too many parts', `${LOCKFILE}:extra`],
    ['non-numeric port', 'LeagueClient:1:abc:pw:https'],
    ['port out of range', 'LeagueClient:1:70000:pw:https'],
    ['empty password', 'LeagueClient:1:2::https'],
    ['unknown protocol', 'LeagueClient:1:2:pw:ftp'],
  ])('rejects %s', (_, text) => {
    expect(parseLockfile(text)).toBeNull()
  })
})

describe('parseCommandLine', () => {
  it('reads the LCU port, token, pid and install dir, not the Riot Client ones', () => {
    expect(parseCommandLine(COMMAND_LINE)).toEqual({
      credentials: {
        pid: 23964,
        port: 64689,
        password: 'lcuTOKEN',
        protocol: 'https',
        source: 'process',
      },
      installDir: 'C:\\Riot Games\\League of Legends',
    })
  })

  it('returns no credentials when the token is missing', () => {
    const result = parseCommandLine('LeagueClientUx.exe --app-port=64689')
    expect(result.credentials).toBeNull()
  })
})

describe('findCredentials', () => {
  const creds = parseLockfile(LOCKFILE)
  const findCredentials = (options) => find({ isAlive: () => true, ...options })

  it('prefers the configured install dir lockfile and skips the process lookup', async () => {
    const readLockfile = vi.fn(async (dir) => (dir === 'D:\\LoL' ? creds : null))
    const getCommandLine = vi.fn()
    const result = await findCredentials({
      installDir: 'D:\\LoL',
      defaultDirs: ['C:\\Default'],
      readLockfile,
      getCommandLine,
    })
    expect(result).toBe(creds)
    expect(getCommandLine).not.toHaveBeenCalled()
  })

  it("falls back to the running client's install dir lockfile", async () => {
    const readLockfile = vi.fn(async (dir) =>
      dir === 'C:\\Riot Games\\League of Legends' ? creds : null,
    )
    const result = await findCredentials({
      defaultDirs: ['C:\\Elsewhere'],
      readLockfile,
      getCommandLine: async () => COMMAND_LINE,
    })
    expect(result).toBe(creds)
  })

  it('falls back to command line arguments when no lockfile is readable', async () => {
    const result = await findCredentials({
      defaultDirs: ['C:\\Elsewhere'],
      readLockfile: async () => null,
      getCommandLine: async () => COMMAND_LINE,
    })
    expect(result).toMatchObject({ port: 64689, password: 'lcuTOKEN', source: 'process' })
  })

  it('skips a stale lockfile whose process has exited', async () => {
    const result = await findCredentials({
      defaultDirs: ['C:\\Riot Games\\League of Legends'],
      readLockfile: async () => creds,
      isAlive: () => false,
      useProcess: false,
    })
    expect(result).toBeNull()
  })

  it('returns null when the client is not running', async () => {
    const result = await findCredentials({
      defaultDirs: ['C:\\Elsewhere'],
      readLockfile: async () => null,
      getCommandLine: async () => null,
    })
    expect(result).toBeNull()
  })
})
