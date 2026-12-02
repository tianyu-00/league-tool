import { useState } from 'react'
import { APP_NAME } from '@shared/app-info.js'
import { REGIONS } from '@shared/regions.js'
import { useAppVersion } from '@/lib/hooks.js'

// Every control has the same height (fixed, not padding-based: inputs and selects size
// differently with padding) and fills the row's fixed-width control column.
const CONTROL =
  'h-9 w-full rounded-md border border-line-strong bg-raised px-3 text-sm text-fg placeholder:text-fg-faint focus:border-accent focus:ring-1 focus:ring-accent focus:outline-none'

/**
 * @param {{
 *   settings: import('@/lib/hooks.js').Settings,
 *   onSave: (patch: object) => Promise<{ ok: boolean, issues?: string[] }>,
 * }} props
 */
export default function SettingsPage({ settings, onSave }) {
  const [installDir, setInstallDir] = useState(settings.installDir ?? '')
  const [region, setRegion] = useState(settings.regionOverride ?? '')
  const version = useAppVersion()
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState(
    /** @type {{ ok: boolean, issues?: string[] } | null} */ (null),
  )

  const dirty =
    installDir.trim() !== (settings.installDir ?? '') || region !== (settings.regionOverride ?? '')

  async function handleSubmit(event) {
    event.preventDefault()
    setSaving(true)
    setResult(null)
    const next = await onSave({
      installDir: installDir.trim() || null,
      regionOverride: region || null,
    })
    setSaving(false)
    setResult(next)
    if (next.ok) setInstallDir((value) => value.trim())
  }

  return (
    <section className="mx-auto max-w-3xl space-y-6 p-8">
      <h1 className="text-2xl font-semibold">Settings</h1>

      <form onSubmit={handleSubmit} className="space-y-4">
        <SettingsGroup title="General">
          <SettingRow
            id="install-dir"
            title="League install folder"
            description="Leave empty to detect it automatically. Only needed if League is not in the default folder."
          >
            <input
              id="install-dir"
              type="text"
              value={installDir}
              onChange={(e) => setInstallDir(e.target.value)}
              placeholder="Auto-detect"
              spellCheck={false}
              className={CONTROL}
            />
          </SettingRow>

          <SettingRow
            id="region"
            title="Region"
            description="Server used for match history and player lookup."
          >
            <select
              id="region"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className={CONTROL}
            >
              <option value="">Auto (from client)</option>
              {REGIONS.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name} ({r.code})
                </option>
              ))}
            </select>
          </SettingRow>
        </SettingsGroup>

        {result && !result.ok && (
          <ul role="alert" className="space-y-1 text-sm text-danger">
            {result.issues?.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        )}

        <div className="flex items-center justify-end gap-4">
          {result?.ok && !dirty && <span className="text-sm text-ok">Saved</span>}
          <button
            type="submit"
            disabled={!dirty || saving}
            className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>

      <SettingsGroup title="About">
        <SettingRow title="Version" description={APP_NAME}>
          <p className="text-sm text-fg-muted tabular-nums sm:text-right">
            {version ? `v${version}` : '…'}
          </p>
        </SettingRow>
      </SettingsGroup>
    </section>
  )
}

/** A titled card of setting rows separated by dividers. */
function SettingsGroup({ title, children }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-semibold text-fg-soft">{title}</legend>
      <div className="divide-y divide-line rounded-lg border border-line bg-surface">
        {children}
      </div>
    </fieldset>
  )
}

/**
 * One setting: title and description on the left, its control on the right. Without an `id`
 * the row is read-only (no control to label), e.g. the version.
 */
function SettingRow({ id, title, description, children }) {
  const Title = id ? 'label' : 'div'
  return (
    <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
      <div className="min-w-0">
        <Title htmlFor={id} className="block text-sm font-medium text-fg">
          {title}
        </Title>
        <p className="mt-0.5 text-xs text-fg-subtle">{description}</p>
      </div>
      <div className="w-full shrink-0 sm:w-72">{children}</div>
    </div>
  )
}
