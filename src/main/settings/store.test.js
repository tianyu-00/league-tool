import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, createSettingsStore, parseSettings } from './store.js'

let dir
let filePath

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'settings-test-'))
  filePath = join(dir, 'nested', 'settings.json')
})
afterEach(() => rm(dir, { recursive: true, force: true }))

describe('parseSettings', () => {
  it('keeps valid fields and falls back per field for invalid ones', () => {
    const settings = parseSettings({
      installDir: 'D:\\Games\\League of Legends',
      regionOverride: 'MOON',
      sidebarCollapsed: 'yes',
      unknownKey: 1,
    })
    expect(settings).toEqual({ ...DEFAULT_SETTINGS, installDir: 'D:\\Games\\League of Legends' })
  })

  it('keeps a known interface size and falls back to the default for an unknown one', () => {
    expect(parseSettings({ uiScale: 1.3 }).uiScale).toBe(1.3)
    expect(parseSettings({ uiScale: 7 }).uiScale).toBe(1)
  })

  it('treats a blank install dir as auto-detect', () => {
    expect(parseSettings({ installDir: '   ' }).installDir).toBeNull()
  })

  it.each([null, 42, 'text', ['EUW']])('gives defaults for non-object input %j', (raw) => {
    expect(parseSettings(raw)).toEqual(DEFAULT_SETTINGS)
  })
})

describe('the build source', () => {
  it('takes the augment source of a file saved before it existed, and keeps its own once saved', () => {
    expect(parseSettings({ championInfoSource: 'arammayhem' })).toMatchObject({
      championInfoSource: 'arammayhem',
      buildSource: 'arammayhem',
    })
    expect(parseSettings({ championInfoSource: 'arammayhem', buildSource: 'opgg' })).toMatchObject({
      championInfoSource: 'arammayhem',
      buildSource: 'opgg',
    })
    expect(parseSettings({})).toMatchObject({ buildSource: 'opgg' })
  })
})

describe('settings store', () => {
  it('gives defaults when the file is missing or corrupt', async () => {
    expect(await createSettingsStore({ filePath }).load()).toEqual(DEFAULT_SETTINGS)

    const corrupt = join(dir, 'corrupt.json')
    await writeFile(corrupt, '{"installDir": "C:\\', 'utf8')
    expect(await createSettingsStore({ filePath: corrupt }).load()).toEqual(DEFAULT_SETTINGS)
  })

  it('keeps the old settings when a save fails, so the app and the file agree', async () => {
    await mkdir(filePath, { recursive: true }) // a folder where the file goes: the save cannot work
    const store = createSettingsStore({ filePath })
    await store.load()
    await expect(store.update({ autoStartMatch: true })).rejects.toThrow()
    expect(store.get().autoStartMatch).toBe(false)
  })

  it('saves an update and loads it back in a fresh store', async () => {
    const store = createSettingsStore({ filePath })
    await store.load()
    await store.update({
      regionOverride: 'EUW',
      sidebarCollapsed: true,
      mayhemAutoSpells: true,
      flashKey: 'D',
      autoAcceptDelay: 1.5, // a delay can have decimals
    })

    const reloaded = await createSettingsStore({ filePath }).load()
    expect(reloaded).toEqual({
      installDir: null,
      regionOverride: 'EUW',
      sidebarCollapsed: true,
      uiScale: 1,
      mayhemAutoSpells: true,
      mayhemAutoItems: false,
      itemSetDiversify: false,
      mayhemChatNote: false,
      postGameAutoOpen: true,
      checkUpdatesOnStart: true,
      championInfoSource: 'opgg',
      buildSource: 'opgg',
      opggCombos: false,
      debugMode: false,
      togetherThreshold: 3,
      autoAcceptMatch: false,
      autoAcceptDelay: 1.5,
      autoHonor: false,
      autoHonorType: 'HEART',
      autoHonorDelay: 0,
      autoPlayAgain: false,
      autoPlayAgainDelay: 5,
      autoStartMatch: false,
      autoStartDelay: 5,
      autoRunes: false,
      champSelectAutoOpen: true,
      augmentRecognition: false,
      itemAdvice: false,
      aiApiKey: '',
      aiModel: 'gemini-3.5-flash-lite',
      adviceMode: 'hold',
      adviceAtStart: false,
      adviceKey: 'Tab',
      flashKey: 'D',
    })
    // Changing the spells by themselves is an opt-in: off until the player turns it on.
    expect(DEFAULT_SETTINGS.mayhemAutoSpells).toBe(false)
    expect(DEFAULT_SETTINGS.flashKey).toBe('keep')
  })

  it('keeps both of two concurrent updates', async () => {
    const store = createSettingsStore({ filePath })
    await store.load()
    await Promise.all([
      store.update({ sidebarCollapsed: true }),
      store.update({ installDir: 'D:\\LoL' }),
    ])
    const saved = JSON.parse(await readFile(filePath, 'utf8'))
    expect(saved).toMatchObject({ sidebarCollapsed: true, installDir: 'D:\\LoL' })
  })

  it.each([
    ['unknown key', { theme: 'dark' }],
    ['wrong type', { sidebarCollapsed: 'true' }],
    ['unknown region', { regionOverride: 'MOON' }],
    ['unknown interface size', { uiScale: 3 }],
    ['non-boolean auto spells', { mayhemAutoSpells: 'yes' }],
    ['unknown flash key', { flashKey: 'Q' }],
    ['accept delay too long', { autoAcceptDelay: 30 }],
    ['unknown honor', { autoHonorType: 'BEST' }],
    ['honor delay too long', { autoHonorDelay: 60 }],
    ['often together under two games', { togetherThreshold: 1 }],
    ['often together over ten games', { togetherThreshold: 11 }],
    ['often together half a game', { togetherThreshold: 2.5 }],
    ['play again delay too long', { autoPlayAgainDelay: 90 }],
    ['non-object', 'EUW'],
  ])('rejects a patch with %s and leaves settings unchanged', async (_, patch) => {
    const store = createSettingsStore({ filePath })
    await store.load()
    await store.update({ regionOverride: 'KR' })

    await expect(store.update(patch)).rejects.toMatchObject({ name: 'SettingsValidationError' })
    expect(store.get().regionOverride).toBe('KR')
    expect(JSON.parse(await readFile(filePath, 'utf8')).regionOverride).toBe('KR')
  })
})
