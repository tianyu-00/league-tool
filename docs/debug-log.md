# Debug mode and the Log page

Debug mode records what the app sends and receives, and why each automation acts, so a problem can
be looked at afterwards (or by someone else). It is off by default. **While it is off nothing is
recorded**: no entries, no file, no folder. The existing warnings still go to the console only.

Switch it on in Settings > General > Debug mode, or with the switch at the top of the Log page.
While it records, a "Debug" marker shows in the title bar; click it to open the log.

## What is recorded

Each entry has a time, a source, a level (info, warn, error), a one-line message and, where there
is one, the data (what was sent and what came back).

| Source (chip)  | What                                                                                                                                               |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client (`lcu`) | Every request the app makes to the League client: method, path, status, how long it took, the body sent and the body received. Images are skipped. |
| Events         | Everything the League client pushes (champion select, phase, lobby, queue ...): the event type, the address and the payload.                       |
| Automations    | Why an automation did or did not act: what it saw (phase, lobby state, ballot, settings) and what it decided. Also the update check.               |
| Page (`ipc`)   | What the app's own page asked the app for, with the answer (`rewards:list`, `settings:update` ...).                                                |
| Remote         | GitHub (update check), OP.GG and arammayhem.com (builds), Riot's servers (match history), the game's local API: address, status, time, answer.     |
| App            | Debug mode switched on or off, and the League client connection coming and going.                                                                  |

## What is kept out

The log has **names, ids and game data**; that is what it is for. It is never meant to hold
credentials, and these are replaced with `[hidden]` before an entry is kept (`src/main/debug/redact.js`):

- A value under a key that looks like a credential: token, jwt, password, secret, authorization,
  cookie, credential, api key (so `accessToken`, `mucJwtDto`, `multiUserChatPassword` ...).
- A string that looks like a token wherever it is: a JWT (three dot-separated parts starting `eyJ`)
  or `Bearer ...`. The League client pushes its session token as a bare string, with no key.
- The data of an address that serves credentials: a request path or event address containing
  token, password, secret, credential, entitlement, authoriz or cookie.
- Request headers are never recorded (the login token for Riot's servers is one), and neither is
  the League client's lockfile password.

Long values are shortened (strings 2000 characters, lists 200 items, an entry's data about 20 000
characters). Check a log before you share it anyway: it contains your Riot ID, your puuid and the
names of the players in your games. It stays on this computer.

## Where it is

- On the Log page: the last 3000 entries of this run, oldest first, following the newest. Filter by
  source and level, search the messages and the data, Pause, Copy (the entries that match), Clear
  (the list only) and Open folder. Click an entry to see its data.
- On disk: `%APPDATA%\League Tool\logs\debug.log`, one JSON object per line. At 5 MB it rotates to
  `debug.1.log` ... and keeps 5 files. Clear does not delete files; delete them by hand.

## Adding to it

- A service that should explain a decision takes a `debug(message, data)` function (default: does
  nothing) and is given `debug` in `src/main/services/index.js`. Say what it saw and what it
  decided; the log is only useful if a skipped action says why.
- Anything new that can carry a credential belongs in `redact.js` (a key, a pattern or an address),
  with a test: the log is the one place a token could be written to disk.
