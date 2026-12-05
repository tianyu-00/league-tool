# Releases and the update check

The app looks for a newer version by reading the **latest GitHub release** of its repository
(`REPO` in `src/shared/app-info.js`, next to the app name). It only reads; it never downloads or
installs anything. When the release is newer than the running version, Settings > About shows
"Version X is available" with a link to the release page, and the Settings item in the sidebar gets a
dot.

## What the app asks

- `GET https://api.github.com/repos/{owner}/{name}/releases/latest`, once a few seconds after
  start (Settings > General > "Check for updates on startup", on by default) and on every click on
  "Check for updates". Only the app name is sent, as the user agent: no login, no cookies, nothing
  about the player.
- Results are kept for 5 minutes by the HTTP helper, and a click on the button asks again. GitHub
  allows 60 requests an hour without a login; a limit shows as "GitHub is limiting requests".
- The release's `tag_name` must be a version (`v0.27.0` or `0.27.0`, optionally with a suffix) and
  its page must be under `https://github.com/{owner}/{name}/releases/`; anything else is refused,
  so the Download link can only lead to that repository's releases. Drafts and pre-releases are
  ignored.
- A repository with no release, or a **private** one, answers 404. The app then says "No release
  found. If the repository is private, the check cannot see it." The check only works for a public
  repository.

## Publishing a release

1. Finish the work and keep `package.json` and `VERSION` on the new version (CHANGELOG entry too).
2. Tag it: `git tag v0.27.0` and `git push origin v0.27.0`.
3. Build the installer: `npm run package:win` (it lands in `dist/`).
4. On GitHub, make a release from that tag, attach the installer, and **publish** it (not a draft,
   not marked as a pre-release).

The app compares the numbers (`0.26.10` is above `0.26.9`), so any tag in the usual form works.
