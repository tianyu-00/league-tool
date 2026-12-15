# Releases and the update check

The app looks for a newer version by reading the **latest GitHub release** of its repository
(`REPO` in `src/shared/app-info.js`, next to the app name). The check only reads. When the release
is newer than the running version, Settings > Updates shows "Version X is available" and the
Settings item in the sidebar gets a dot.

**Installing:** a copy set up with the installer (it has an uninstaller next to the program) shows
an Install button. It uses `electron-updater`, which reads `latest.yml` from the same release,
downloads `League-Tool-Setup-<version>.exe` (checked against the SHA-512 in `latest.yml`) and, on
"Restart to update", installs it silently and starts the new version. Nothing is downloaded before
the click. The portable zip and a development run show a Download link to the release page instead.
The release workflow must therefore upload `latest.yml` and the installer's `.blockmap` with the
installer. The first release with this feature cannot update older versions: install it by hand once.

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

Pushing to `main` releases nothing. Pushing to the **`publish`** branch does: the workflow in
`.github/workflows/release.yml` builds the installer and the portable zip and publishes a GitHub
release for the version in `package.json`.

1. Finish the work on `main`: the new version in `package.json` and `VERSION`, and its entry in
   `CHANGELOG.md` (the release's text is that entry). Push `main` as usual.
2. Publish: `git push origin main:publish`. The first time, this creates the branch; after that it
   moves it to what `main` is now. (Merging `main` into a `publish` branch works just as well.)
3. Watch it on GitHub (Actions > Release). It takes a few minutes. The release appears with
   `League-Tool-Setup-<version>.exe` and `League-Tool-<version>-portable.zip`, and a tag
   `v<version>` on the commit that was pushed.

What the workflow checks, and stops on:

- `package.json` and `VERSION` have the same version.
- That version has no release or tag yet. A version that is out is never replaced: raise the
  version and push again.
- `npm run lint` and `npm test` pass.
- `CHANGELOG.md` has a non-empty entry for the version (`scripts/release-notes.mjs`).

Needs: GitHub Actions turned on for the repository, and the workflow's own token allowed to write
(the file asks for `contents: write`; a repository or organisation setting that makes tokens
read-only would stop it). No personal token is used. The build is unsigned, so Windows SmartScreen
warns when the installer is run.

A release can still be made by hand: tag it, build with `npm run package:win`, and publish a GitHub
release with the installer (a draft or pre-release is ignored by the update check).
