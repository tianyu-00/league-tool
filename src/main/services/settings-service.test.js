import { describe, expect, it, vi } from 'vitest'
import { createSettingsService } from './settings-service.js'

describe('settings service', () => {
  it('saves even when a listener fails, and the other listeners still hear of it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const service = createSettingsService({
      store: { get: () => ({}), update: async (patch) => ({ ...patch }) },
    })
    const heard = vi.fn()
    service.onChange(() => {
      throw new Error('Titlebar overlay is not enabled')
    })
    service.onChange(heard)

    await expect(service.update({ autoStartMatch: false })).resolves.toEqual({
      autoStartMatch: false,
    })
    expect(heard).toHaveBeenCalledWith({ autoStartMatch: false })
  })

  it('stops telling a listener after it unsubscribes', async () => {
    const service = createSettingsService({
      store: { get: () => ({}), update: async (patch) => ({ ...patch }) },
    })
    const heard = vi.fn()
    const off = service.onChange(heard)
    off()
    await service.update({ debugMode: true })
    expect(heard).not.toHaveBeenCalled()
  })
})
