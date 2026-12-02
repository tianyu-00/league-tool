import { useState } from 'react'
import { REGIONS } from '@shared/regions.js'

/**
 * @param {{
 *   settings: import('@/lib/hooks.js').Settings,
 *   onSave: (patch: object) => Promise<{ ok: boolean, issues?: string[] }>,
 * }} props
 */
export default function SettingsPage({ settings, onSave }) {
  const [installDir, setInstallDir] = useState(settings.installDir ?? '')
  const [region, setRegion] = useState(settings.regionOverride ?? '')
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

      <form onSubmit={handleSubmit} className="space-y-6">
        <Field
          id="install-dir"
          label="League install folder"
          hint="Leave empty to detect it automatically. Only needed if League is not in the default folder."
        >
          <input
            id="install-dir"
            type="text"
            value={installDir}
            onChange={(e) => setInstallDir(e.target.value)}
            placeholder="C:\Riot Games\League of Legends"
            spellCheck={false}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-sky-500 focus:ring-1 focus:ring-sky-500 focus:outline-none"
          />
        </Field>

        <Field
          id="region"
          label="Region"
          hint="Which server to use for match history and player lookup. Auto uses the client's region."
        >
          <select
            id="region"
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:ring-1 focus:ring-sky-500 focus:outline-none sm:w-72"
          >
            <option value="">Auto (from client)</option>
            {REGIONS.map((r) => (
              <option key={r.code} value={r.code}>
                {r.name} ({r.code})
              </option>
            ))}
          </select>
        </Field>

        <div className="flex items-center justify-end gap-4">
          {result?.ok && !dirty && <span className="text-sm text-emerald-400">Saved</span>}
          <button
            type="submit"
            disabled={!dirty || saving}
            className="rounded-md bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>

        {result && !result.ok && (
          <ul role="alert" className="space-y-1 text-sm text-red-400">
            {result.issues?.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        )}
      </form>
    </section>
  )
}

function Field({ id, label, hint, children }) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium text-slate-200">
        {label}
      </label>
      {children}
      <p className="text-xs text-slate-500">{hint}</p>
    </div>
  )
}
