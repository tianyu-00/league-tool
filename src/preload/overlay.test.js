import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { IPC } from '@shared/ipc-channels.js'

describe('the overlay preload', () => {
  it('uses the channel names the main process uses', () => {
    const source = readFileSync(new URL('./overlay.js', import.meta.url), 'utf8')
    expect(source).toContain(`'${IPC.OVERLAY_STATE}'`)
    expect(source).toContain(`'${IPC.OVERLAY_CHANGED}'`)
    expect(source).toContain(`'${IPC.ADVICE_STATE}'`)
    expect(source).toContain(`'${IPC.ADVICE_CHANGED}'`)
    // It must not import another file: a sandboxed preload cannot load them.
    expect(source).not.toMatch(/from '@shared|require\(['"]\./)
  })
})
