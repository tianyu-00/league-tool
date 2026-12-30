# League Tool (placeholder name)

Desktop companion for the League of Legends client. Personal project, Windows-first. Data comes from two sources:

1. **LCU** (local): REST + websocket on the running client, authenticated with the lockfile
   credentials. Lobby, champ select, gameflow, client state.
2. **SGP** (Service Gateway Platform): Riot's remote gateway, called with tokens obtained through
   the LCU. Match history, player lookup, other remote data, per region/server.

SGP is undocumented and can change without notice. Open-source League client tools can be used as
a reference for how SGP auth and endpoints work; do not copy code wholesale.

## Stack

Electron (main/preload/renderer) · JavaScript ES modules, no TypeScript (JSDoc `@typedef` for data
shapes) · React 19 · Tailwind CSS v4 (`@tailwindcss/vite`, `@import 'tailwindcss'`) · electron-vite ·
Vitest · electron-builder · zod · ws · ESLint 9 (flat config) + Prettier.

## Commands

- `npm install` — install deps (Node >= 22.12)
- `npm run dev` — run the app with hot reload
- `npm run build` — build to `out/`
- `npm run package:win` — build the Windows installer into `dist/`
- `npm test` — run Vitest once (`npm run test:watch` to watch)
- `npm run lint` / `npm run format` — ESLint / Prettier

## Structure

```
src/main/            Electron main process
  index.js           window creation, security settings
  ipc.js             IPC handlers; delegate to services only
  lcu/               LCU client: lockfile, REST, websocket, event parsing
  sgp/               SGP client: auth/tokens, region->server map, cache, rate limit, zod schemas
  stats/             third-party stats (OP.GG, arammayhem.com): client, cache, zod schemas
  live/              the game's own Live Client Data API (local, only while a game runs)
  ai/                Gemini client for the item advice (player's own key; docs/item-advice.md)
  ddragon/           Riot's public static data (Data Dragon): which maps each item is sold on
  vision/            reading the augment choice off the League window: capture, OCR, matching
  overlay/           the in-game overlay window (transparent, click-through, always on top)
  services/          service layer combining LCU + SGP; the only API IPC handlers use
  debug/             debug log (opt-in): logger, redaction of credentials, traced fetch (docs/debug-log.md)
  update/            update check: latest GitHub release, version compare (see docs/releases.md)
  settings/          settings file: zod schema, defaults, validated updates, atomic writes
src/preload/         contextBridge API exposed as `window.api`
src/renderer/        React UI (src/renderer/src), Tailwind in index.css
src/shared/          constants shared by all three sides (IPC channel names, app name)
resources/           the app icon: icon.svg is the source; scripts/make-icons.cjs makes icon.png and build/icon.ico
```

Path aliases: `@shared` -> `src/shared` (all targets), `@` -> `src/renderer/src` (renderer).

## Conventions

- The UI never calls LCU or SGP directly: renderer -> `window.api` -> IPC -> service -> lcu/sgp.
- LCU and SGP stay in separate modules and do not import each other; services combine them.
- Everything from SGP is validated with zod at the module boundary and returned in a normalised
  shape. Raw SGP responses never leave `src/main/sgp`. Failures degrade gracefully (typed error /
  empty result), never crash.
- SGP requests go through a cache and a rate limiter. Never hit the endpoints in a loop.
- Security: `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`. Expose narrow
  functions from preload, never `ipcRenderer` or Node APIs. Add channel names to `src/shared/ipc-channels.js`.
- Do not build anything that automates gameplay or gives an unfair in-game advantage (Riot's rules).
  Automation tools are limited to the lobby and the screens after a game (so far: accepting the match, honoring a teammate, going back to the lobby, starting the next queue after a game), opt-in (a setting, off by
  default) and never act inside the game.
  Never read or write the game's memory or files or inject into the game process; screen capture
  of the display the game is on (only the card areas are read; never stored or sent) and a
  separate overlay window are fine. No augment win rates (tiers, scores
  and pick rates only).
- The debug log (`src/main/debug`) records only while debug mode is on, and never a credential:
  anything it keeps goes through `redact.js` (keys, token-looking strings, credential addresses),
  with a test for each new case. Services explain decisions with an injected `debug(message, data)`.
- Third-party stats (OP.GG, arammayhem.com) live in `src/main/stats` and follow the SGP rules: zod
  at the boundary, normalised shapes, cache and rate limiter, graceful failure; credit the source
  in the README (not in the UI).
- Colours: use the palette roles defined in `@theme` in `src/renderer/src/index.css` (`bg-surface`,
  `text-fg-muted`, `border-line`, `bg-accent`, …), never Tailwind colour families like `slate-800`.
- Prettier: no semicolons, single quotes, width 100. Use JSDoc for shapes of LCU/SGP data.
- The app name is a placeholder; keep it in `src/shared/app-info.js`, `package.json` and
  `electron-builder.yml` so renaming is easy.
- Version lives in `package.json` and `VERSION`; keep them in sync. The app's update check reads the
  latest GitHub release of `REPO` (`src/shared/app-info.js`); how to publish one is in `docs/releases.md`.
  Pushing `main` to the `publish` branch releases it (`.github/workflows/release.yml`); `main` alone does not.

## Gotchas

- Preload must be CommonJS (sandbox); the electron-vite config emits `out/preload/index.cjs`.
- Verified LCU details (lockfile, args, websocket frames, restart timing) are in `docs/lcu.md`.
- The LCU uses a self-signed certificate; only relax TLS verification for the local LCU connection.
- LCU credentials come from the lockfile (`port`, `password`, `protocol`); the port and token change
  every client launch, so reconnect and re-read on client restart.
- The League client only runs on Windows/macOS; on Linux, develop against recorded fixtures/mocks.
- npm gates install scripts: if `npm run dev` says Electron failed to install, run
  `node node_modules/electron/install.js`.

## Workflow

- Read PLAN.md and TODO.md at the start of a session.
- Update PLAN.md as you work.
- Add a test only when a change touches crucial behaviour (lockfile parsing, LCU connection and
  reconnect, event parsing, SGP token handling, region mapping, SGP response parsing, core feature
  logic) or fixes a bug that could regress. Keep the suite small and fast; don't test trivial
  getters, config or styling, and mock only what you must.
- Run the tests before finishing any feature or fix.
- Update CHANGELOG.md and the version when finishing a feature or fix (fix = patch, feature =
  minor, breaking = major).
