import { phaseLabel } from '@/lib/gameflow.js'

/**
 * @param {{
 *   status: 'disconnected' | 'connecting' | 'connected',
 *   summoner: { gameName: string, tagLine: string, summonerLevel: number } | null,
 *   phase: string | null,
 * }} props
 */
export default function HomePage({ status, summoner, phase }) {
  return (
    <section className="mx-auto max-w-3xl space-y-6 p-8">
      <h1 className="text-2xl font-semibold">Home</h1>

      {status !== 'connected' ? (
        <div className="rounded-lg border border-dashed border-line-strong p-8 text-center text-fg-muted">
          {status === 'connecting'
            ? 'Connecting to the League client…'
            : 'Start the League client to see your account and game status here.'}
        </div>
      ) : (
        <dl className="grid gap-4 sm:grid-cols-2">
          <Card label="Summoner">
            {summoner ? (
              <>
                {/* Baseline-aligned so the smaller tag sits on the name's text line. */}
                <div className="flex min-w-0 items-baseline gap-1.5">
                  <span data-part="name" className="truncate">
                    {summoner.gameName}
                  </span>
                  <span data-part="tag" className="shrink-0 text-sm font-normal text-fg-subtle">
                    #{summoner.tagLine}
                  </span>
                </div>
                <div className="mt-1 text-sm font-normal text-fg-muted">
                  Level {summoner.summonerLevel}
                </div>
              </>
            ) : (
              <Placeholder />
            )}
          </Card>
          <Card label="Game status">{phaseLabel(phase) ?? <Placeholder />}</Card>
        </dl>
      )}
    </section>
  )
}

function Card({ label, children }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-5">
      <dt className="text-xs font-medium tracking-wide text-fg-subtle uppercase">{label}</dt>
      <dd className="mt-2 text-lg font-semibold text-fg">{children}</dd>
    </div>
  )
}

function Placeholder() {
  return <span className="text-fg-faint">—</span>
}
