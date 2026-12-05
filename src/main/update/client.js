import { z } from 'zod'
import { REPO } from '@shared/app-info.js'
import { StatsError } from '../stats/errors.js'
import { parseVersion } from './version.js'

/**
 * The latest GitHub release. Only what the check needs is read; the body is never kept.
 * `releases/latest` already leaves out drafts and pre-releases, and both are refused here too.
 */
const releaseSchema = z.object({
  tag_name: z.string().min(1).max(64),
  html_url: z.string().max(500),
  name: z.string().max(200).nullable().catch(null),
  published_at: z.string().max(40).nullable().catch(null),
  draft: z.boolean().catch(false),
  prerelease: z.boolean().catch(false),
})

/**
 * @typedef {{ kind: 'none' } | { kind: 'release', tag: string, version: string, url: string,
 *   name: string | null, publishedAt: string | null }} LatestRelease
 *   `none`: the repository has no release (or is not visible: a private one answers 404).
 */

/**
 * Reads the latest release of the app's repository from the GitHub API (public, no login: only
 * the app name is sent as user agent). The release page's address must be a page of that
 * repository's releases, so the Download link can only ever lead there.
 *
 * @param {{
 *   http: Pick<import('../stats/http.js').StatsHttp, 'getJson' | 'clearCache'>,
 *   repo?: { owner: string, name: string },
 *   ttlMs?: number,
 * }} deps
 */
export function createUpdateClient({ http, repo = REPO, ttlMs = 5 * 60_000 }) {
  const api = `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}/releases/latest`
  const releasesPage = `https://github.com/${repo.owner}/${repo.name}/releases/`

  return {
    /** @returns {Promise<LatestRelease>} Throws a StatsError when GitHub cannot be read. */
    async latest() {
      let release
      try {
        release = await http.getJson(api, releaseSchema, ttlMs)
      } catch (error) {
        if (error instanceof StatsError && error.code === 'HTTP' && error.status === 404) {
          return { kind: 'none' }
        }
        throw error
      }
      const parsed = parseVersion(release.tag_name)
      if (
        !parsed ||
        release.draft ||
        release.prerelease ||
        !release.html_url.startsWith(releasesPage)
      ) {
        throw new StatsError('github.com returned a release the app cannot use', {
          code: 'INVALID_RESPONSE',
        })
      }
      return {
        kind: 'release',
        tag: release.tag_name,
        version: parsed.join('.'),
        url: release.html_url,
        name: release.name,
        publishedAt: release.published_at,
      }
    },

    /** Forget the last answer, so the next `latest()` asks GitHub again. */
    forget: () => http.clearCache(),
  }
}

/** @typedef {ReturnType<typeof createUpdateClient>} UpdateClient */
