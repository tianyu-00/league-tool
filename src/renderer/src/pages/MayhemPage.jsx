import { useState } from 'react'
import ChampionPicker from '@/components/ChampionPicker.jsx'
import ExternalLink from '@/components/ExternalLink.jsx'
import GameIcon from '@/components/GameIcon.jsx'
import Panel from '@/components/Panel.jsx'
import AugmentColumns from '@/components/mayhem/AugmentColumns.jsx'
import BuildPanel from '@/components/mayhem/BuildPanel.jsx'
import ComboList from '@/components/mayhem/ComboList.jsx'
import RunePanel from '@/components/mayhem/RunePanel.jsx'
import { INFO_MODES, ROLES, follow, modeOfChampSelect, roleOfPlayer } from '@/lib/champion-info.js'
import { percent } from '@/lib/mayhem.js'
import {
  useArenaChampion,
  useArenaTiers,
  useChampSelect,
  useChampionAliases,
  useChampionBuild,
  useGameNames,
  useMayhemChampion,
  useMatchRoster,
  useMayhemTiers,
  useSettings,
} from '@/lib/hooks.js'

/**
 * Champion info: pick a champion and a mode to see its build (summoner spells, items, skill order
 * and runes; for Summoner's Rift, a role), and for ARAM: Mayhem also its augments by rarity and its
 * curated combos; Arena has its own page of data (placements, augments by pick rate, build and the
 * teammates that fit). In a champion select the page follows the player's champion, the mode and (on
 * the Rift) the role, including bench swaps; picking another by hand sticks until the champion
 * select changes it again.
 */
export default function MayhemPage() {
  const champions = useGameNames('champion')
  const aliases = useChampionAliases()
  // Where the Mayhem data comes from: the player's choice (also used by the overlay).
  const { settings, update } = useSettings()
  const source = settings?.championInfoSource
  const buildSource = settings?.buildSource
  const tiers = useMayhemTiers(source)
  const realChampSelect = useChampSelect()
  // Debug mode's sample game stands in for a champion select when none is running.
  const roster = useMatchRoster()
  const sample = roster.source === 'sample' && !realChampSelect.active
  const champSelect = sample
    ? {
        ...realChampSelect,
        active: true,
        queueId: roster.queueId,
        championId: roster.players.find((p) => p.isMe)?.championId ?? null,
        players: roster.players,
      }
    : realChampSelect
  // A champion select of a mode with builds: the page follows it.
  const champMode = modeOfChampSelect(champSelect)
  const following = champMode ? champSelect.championId : null

  // When the champion, mode or role in champ select changes, show it (adjusting state while
  // rendering, the way React documents it, so no frame shows the old one).
  const [championFollow, setChampionFollow] = useState(
    /** @type {{ selected: number | null, seen: number | null }} */ ({
      selected: null,
      seen: null,
    }),
  )
  const currentChampion = follow(championFollow, following)
  if (currentChampion !== championFollow) setChampionFollow(currentChampion)
  const selected = currentChampion.selected
  const setSelected = (/** @type {number | null} */ id) =>
    setChampionFollow({ ...currentChampion, selected: id })

  const [modeFollow, setModeFollow] = useState(
    /** @type {{ selected: 'mayhem' | 'arena' | 'aram' | 'rift' | 'urf', seen: 'mayhem' | 'arena' | 'aram' | 'rift' | 'urf' | null }} */ ({
      selected: 'mayhem',
      seen: null,
    }),
  )
  const currentMode = follow(modeFollow, champMode)
  if (currentMode !== modeFollow) setModeFollow(currentMode)
  const mode = currentMode.selected
  const setMode = (/** @type {typeof mode} */ id) => setModeFollow({ ...currentMode, selected: id })

  const myRole = champMode === 'rift' ? roleOfPlayer(champSelect) : null
  const [roleFollow, setRoleFollow] = useState(
    /** @type {{ selected: string | null, seen: string | null }} */ ({
      selected: null,
      seen: null,
    }),
  )
  const currentRole = follow(roleFollow, myRole)
  if (currentRole !== roleFollow) setRoleFollow(currentRole)
  const setRole = (/** @type {string | null} */ id) =>
    setRoleFollow({ ...currentRole, selected: id })

  const mayhem = mode === 'mayhem'
  const arena = mode === 'arena'
  const mayhemData = useMayhemChampion(
    mayhem ? selected : null,
    source,
    settings?.opggCombos ?? false,
    buildSource,
  )
  const arenaData = useArenaChampion(arena ? selected : null)
  const arenaTiers = useArenaTiers(arena)
  const ownBuild = mayhem || arena
  const modeData = useChampionBuild(
    ownBuild ? null : selected,
    ownBuild ? null : /** @type {'aram' | 'rift' | 'urf'} */ (mode),
    mode === 'rift' ? currentRole.selected : null,
  )
  const { loading, data, reload } = mayhem ? mayhemData : arena ? arenaData : modeData
  // The role the data is for: the one asked, or the champion's most played one.
  const role = mode === 'rift' ? (data?.ok ? data.position : currentRole.selected) : null

  // Champions that have Mayhem data (all of them if the tier list could not be loaded), by name;
  // none while it loads, so the list does not change under the player. The other modes have every
  // champion.
  // (The client's list also has the variants of Mayhem's "classic" queue, ids from 60000, with
  // the same names as the real champions: those are left out.)
  const everyChampion = Object.keys(champions)
    .map(Number)
    .filter((id) => id < 10_000)
  // Arena has no champion of the "classic" variants either; its tier list tells who is in it.
  const ids = arena
    ? arenaTiers === null
      ? []
      : arenaTiers.length > 0
        ? arenaTiers.map((t) => t.championId)
        : everyChampion
    : !mayhem
      ? everyChampion
      : tiers === null
        ? []
        : tiers.length > 0
          ? tiers.map((t) => t.championId)
          : everyChampion
  const options = ids
    .filter((id) => champions[id])
    .sort((a, b) => champions[a].localeCompare(champions[b]))
  if (selected && champions[selected] && !options.includes(selected)) options.unshift(selected)

  const ready = Object.keys(champions).length > 0

  return (
    <section className="@container mx-auto w-full max-w-[82rem] space-y-6 p-8">
      <h1 className="text-2xl font-semibold">Champion info</h1>

      {!ready ? (
        <Empty>Start the League client and log in to browse champions.</Empty>
      ) : (
        <>
          {champMode && (
            <div
              role="status"
              className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-accent/40 bg-accent/10 px-4 py-2.5 text-sm"
            >
              <span className="size-2 shrink-0 animate-pulse rounded-full bg-accent" />
              <span className="text-fg">
                {champSelect.championId
                  ? `${sample ? 'Sample game' : 'In champion select'}: following ${champions[champSelect.championId] ?? 'your champion'}`
                  : 'In champion select: waiting for your champion…'}
                {' · '}
                {INFO_MODES.find((m) => m.id === champMode)?.label}
              </span>
              {following && selected !== following && (
                <button
                  type="button"
                  onClick={() => setSelected(following)}
                  className="h-7 rounded-md border border-line-strong px-3 text-xs font-medium text-fg-soft hover:bg-raised hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                >
                  Back to {champions[following] ?? 'my champion'}
                </button>
              )}
            </div>
          )}

          <div className="space-y-3">
            <Tabs label="Game mode" items={INFO_MODES} value={mode} onChange={setMode} />
            {mode === 'rift' && (
              <Tabs label="Role" items={ROLES} value={role} onChange={setRole} small />
            )}
            {mayhem && (
              <>
                <Tabs
                  label="Augments from"
                  items={SOURCES}
                  value={source ?? null}
                  onChange={(id) => void update({ championInfoSource: id })}
                  small
                />
                <Tabs
                  label="Build from"
                  items={SOURCES}
                  value={buildSource ?? null}
                  onChange={(id) => void update({ buildSource: id })}
                  small
                />
              </>
            )}
          </div>

          <div className="flex items-end gap-3">
            {selected ? (
              <GameIcon
                kind="champion"
                id={selected}
                title={champions[selected]}
                className="size-12"
                rounded="rounded-lg"
              />
            ) : null}
            <div className="w-full max-w-xs">
              <label htmlFor="mayhem-champion" className="mb-1 block text-xs text-fg-subtle">
                Champion
              </label>
              <ChampionPicker
                id="mayhem-champion"
                ids={options}
                names={champions}
                aliases={aliases}
                value={selected}
                onChange={setSelected}
              />
            </div>
            {(mayhem || arena) && data?.ok && data.tier && (
              <p className="pb-2 text-sm text-fg-muted">
                {arena ? 'Arena' : 'Mayhem'} tier{' '}
                <span className="font-semibold text-fg">{data.tier.label ?? data.tier.tier}</span> ·
                rank #{data.tier.rank}
              </p>
            )}
          </div>

          {arena ? (
            <ArenaBody
              selected={selected}
              loading={loading}
              data={data}
              reload={reload}
              names={champions}
              onPick={setSelected}
            />
          ) : mayhem ? (
            <Body
              selected={selected}
              loading={loading}
              data={data}
              reload={reload}
              inChampSelect={champMode === 'mayhem'}
              source={data?.ok ? data.source : source}
              buildSource={data?.ok ? data.buildSource : buildSource}
            />
          ) : (
            <ModeBody
              selected={selected}
              mode={/** @type {'aram' | 'rift' | 'urf'} */ (mode)}
              loading={loading}
              data={data}
              reload={reload}
              inChampSelect={champMode === mode}
            />
          )}
        </>
      )}
    </section>
  )
}

/**
 * @param {{
 *   selected: number | null,
 *   loading: boolean,
 *   data: any,
 *   reload: () => void,
 *   inChampSelect: boolean,
 *   source: 'opgg' | 'arammayhem' | undefined,
 *   buildSource: 'opgg' | 'arammayhem' | undefined,
 * }} props
 */
function Body({ selected, loading, data, reload, inChampSelect, source, buildSource }) {
  if (!selected) return <Empty>Pick a champion to see its augments, combos and build.</Empty>
  if (loading) return <Skeleton />
  if (!data?.ok) {
    return (
      <Empty>
        <p className="mb-3">{data?.error?.message ?? 'Stats are not available right now.'}</p>
        <TryAgain onClick={reload} />
      </Empty>
    )
  }
  const missing = /** @type {string[]} */ (data.unavailable)
  // The sites the page used: the augments' and the build's, and arammayhem.com's combos.
  const fromSite = source === 'arammayhem' || buildSource === 'arammayhem' || !!data.combos
  const fromOpgg = source !== 'arammayhem' || buildSource !== 'arammayhem'
  return (
    <div className="space-y-8">
      {missing.length > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-lg border border-warn/40 bg-warn/10 px-4 py-2.5 text-sm text-fg"
        >
          Some data could not be loaded ({missing.join(', ')}).
          <TryAgain onClick={reload} />
        </div>
      )}
      {data.augments && <AugmentColumns augments={data.augments} />}
      {data.combos && <ComboList combos={data.combos} />}
      {data.build && (
        <BuildPanel
          championId={data.championId}
          build={data.build}
          canApplySpells={inChampSelect}
          note={
            buildSource === 'arammayhem'
              ? 'From arammayhem.com: ARAM: Mayhem games, pick rates and win rates of the build (not augments); summoner spells from OP.GG'
              : undefined
          }
        />
      )}
      <p className="text-xs text-fg-subtle">
        Data from {fromOpgg && <ExternalLink href="https://op.gg/">OP.GG</ExternalLink>}
        {fromOpgg && fromSite && ' and '}
        {fromSite && <ExternalLink href="https://arammayhem.com/">arammayhem.com</ExternalLink>}.
      </p>
    </div>
  )
}

/**
 * Arena: how the champion places, its augments by pick rate, the teammates that fit and its build
 * (boots, core builds, prismatic items; no spells or runes). OP.GG data.
 *
 * @param {{
 *   selected: number | null,
 *   loading: boolean,
 *   data: any,
 *   reload: () => void,
 *   names: Record<number, string>,
 *   onPick: (id: number) => void,
 * }} props
 */
function ArenaBody({ selected, loading, data, reload, names, onPick }) {
  if (!selected) return <Empty>Pick a champion to see its Arena augments and build.</Empty>
  if (loading) return <Skeleton />
  if (!data?.ok) {
    return (
      <Empty>
        <p className="mb-3">{data?.error?.message ?? 'Stats are not available right now.'}</p>
        <TryAgain onClick={reload} />
      </Empty>
    )
  }
  const augments = /** @type {any[]} */ (data.augments).map((a) => ({
    ...a,
    tier: null,
    score: 0,
  }))
  const stats = [
    ['Avg. place', data.avgPlace ? data.avgPlace.toFixed(2) : '–'],
    ['1st place', percent(data.firstRate)],
    ['Win rate', percent(data.winRate)],
    ['Pick rate', percent(data.pickRate)],
    ['Ban rate', percent(data.banRate)],
  ]
  return (
    <div className="space-y-8">
      <dl className="flex flex-wrap gap-x-8 gap-y-3 rounded-lg border border-line bg-surface px-5 py-4">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-fg-subtle">{label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
        <div>
          <dt className="text-xs text-fg-subtle">Games</dt>
          <dd className="text-lg font-semibold tabular-nums">{data.games.toLocaleString()}</dd>
        </div>
      </dl>
      {augments.length > 0 && <AugmentColumns augments={augments} />}
      {data.synergies.length > 0 && (
        <Panel title="Plays well with" note="Teammates by games together">
          <ul className="grid gap-x-6 gap-y-2 @2xl:grid-cols-2 @5xl:grid-cols-3">
            {data.synergies.slice(0, 9).map((/** @type {any} */ s) => (
              <li key={s.championId} className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onPick(s.championId)}
                  title={`Show ${names[s.championId] ?? 'this champion'}`}
                  className="shrink-0 rounded-md focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                >
                  <GameIcon
                    kind="champion"
                    id={s.championId}
                    title={names[s.championId]}
                    className="size-8"
                    rounded="rounded-md"
                  />
                </button>
                <span className="min-w-0 flex-1 truncate text-sm text-fg-soft">
                  {names[s.championId] ?? `Champion ${s.championId}`}
                </span>
                <span className="text-xs text-fg-muted tabular-nums">
                  {s.avgPlace ? `${s.avgPlace.toFixed(2)} avg place` : ''} · {percent(s.firstRate)}{' '}
                  1st
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <BuildPanel
        championId={data.championId}
        build={data.build}
        canApplySpells={false}
        importRequest={{ mode: 'arena', position: null }}
        lastItemsTitle="Prismatic items"
        note={`Arena (${data.games.toLocaleString()} games): placements are 1 (best) to 8`}
      />
      <p className="text-xs text-fg-subtle">
        Data from <ExternalLink href="https://op.gg/">OP.GG</ExternalLink>.
      </p>
    </div>
  )
}

/**
 * A row of choices (game modes, roles), one of them picked.
 *
 * @param {{
 *   label: string,
 *   items: { id: string, label: string }[],
 *   value: string | null,
 *   onChange: (id: any) => void,
 *   small?: boolean,
 * }} props
 */
function Tabs({ label, items, value, onChange, small = false }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={value === item.id}
          onClick={() => onChange(item.id)}
          className={`rounded-md font-medium focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none ${
            small ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm'
          } ${
            value === item.id
              ? 'bg-raised text-fg'
              : 'text-fg-muted hover:bg-raised/60 hover:text-fg-soft'
          }`}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}

/**
 * The build and the runes for a mode that has its own data (everything but ARAM: Mayhem).
 *
 * @param {{
 *   selected: number | null,
 *   mode: 'aram' | 'rift' | 'urf',
 *   loading: boolean,
 *   data: any,
 *   reload: () => void,
 *   inChampSelect: boolean,
 * }} props  inChampSelect: a champion select of this mode, so spells and runes can be set.
 */
function ModeBody({ selected, mode, loading, data, reload, inChampSelect }) {
  if (!selected) return <Empty>Pick a champion to see its build and runes.</Empty>
  if (loading) return <Skeleton />
  if (!data?.ok) {
    return (
      <Empty>
        <p className="mb-3">{data?.error?.message ?? 'Stats are not available right now.'}</p>
        <TryAgain onClick={reload} />
      </Empty>
    )
  }
  const request = { mode, position: data.position }
  const label = INFO_MODES.find((m) => m.id === mode)?.label ?? mode
  const roleLabel = ROLES.find((r) => r.id === data.position)?.label
  return (
    <div className="space-y-8">
      <BuildPanel
        championId={data.championId}
        build={data.build}
        canApplySpells={inChampSelect}
        importRequest={request}
        note={`${label}${roleLabel ? `, ${roleLabel}` : ''} at Emerald+ (${data.build.games.toLocaleString()} games)`}
      />
      <RunePanel
        championId={data.championId}
        pages={data.build.runePages}
        request={request}
        canApply={inChampSelect}
      />
    </div>
  )
}

/** Where the ARAM: Mayhem augments and the build can come from (the overlay follows the augments' choice). */
const SOURCES = [
  { id: 'opgg', label: 'OP.GG' },
  { id: 'arammayhem', label: 'ARAM Mayhem (arammayhem.com)' },
]

function Empty({ children }) {
  return (
    <div className="rounded-lg border border-dashed border-line-strong p-8 text-center text-fg-muted">
      {children}
    </div>
  )
}

/** @param {{ onClick: () => void }} props */
function TryAgain({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-8 shrink-0 rounded-md border border-line-strong px-3 text-xs font-medium text-fg-soft hover:bg-raised hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
    >
      Try again
    </button>
  )
}

function Skeleton() {
  return (
    <div className="space-y-4" aria-label="Loading champion data" role="status">
      <div className="grid gap-4 @3xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-72 animate-pulse rounded-lg bg-surface" />
        ))}
      </div>
      <div className="h-32 animate-pulse rounded-lg bg-surface" />
    </div>
  )
}
