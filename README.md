# Matiks Streak Studio

A local-first dashboard for real Matiks streaks. It is independent and not affiliated with Matiks. The app starts empty: it does not add sample accounts or invent completion history.

## Run locally on Windows

1. Extract the ZIP to a normal folder, for example `C:\Matiks-Streak-Studio`.
2. Double-click **`start.bat`**.
3. Wait for setup, then open **http://localhost:3000** if the browser does not open automatically. If port 3000 is busy, the launcher chooses the next free port and prints the URL.
4. **Keep the CMD window open.** Closing it stops the app and its embedded database. Closing only the website tab does not stop the server. Ctrl+C also stops it.

The first run needs internet to install npm packages and, if needed, download portable Node.js 22 LTS or embedded MongoDB. The launcher checks Node.js 20.19+ and verifies the portable Node download checksum. Windows 10/11 64-bit is recommended; administrator rights are not required. If another Streak Studio instance is already running, close its original CMD window first.

### Run manually (Windows, macOS, or Linux)

Requires Node.js 20.19 or newer:

```bash
npm install
npm run dev
```

Open **http://localhost:3000**. To serve the built app locally instead of Vite development mode:

```bash
npm run build
npm start
```

No `.env` file is required for the local browser bridge. The ZIP includes a prebuilt `dist/` for convenience; `npm run build` regenerates it. MongoDB is optional: development tries an embedded database when `MONGODB_URI` is empty. If unavailable, the app uses persistent JSON in `data/`. Do not delete `data/` if you want to keep settings or pairing.

## Connect Matiks without copying tokens

1. Sign in to **https://matiks.com/** in Chrome or Edge.
2. In Streak Studio, open **Help & getting started → Set up browser bridge** (or **Browser bridge** on an authorization warning).
3. Click **Generate setup code**, then **Copy setup code**. This is a private local pairing code, not a Matiks token; do not share it.
4. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge), enable **Developer mode**, click **Load unpacked**, and select the extracted **`browser-bridge`** folder—not the ZIP.
5. Click the extension icon, paste the setup code, and choose **Connect**. If the tracker port changes, generate a new setup code.
6. In Streak Studio, choose **Track account** and enter your real Matiks username. If a token is available and no username is configured, the app can discover the token owner automatically.

**You do not need to keep a Matiks tab open yourself.** The extension checks every minute and on browser startup. When renewal is needed, it opens a temporary background Matiks tab and closes it after success if it opened it. It never closes a tab you opened yourself. If Matiks signs you out, it leaves the temporary tab available for sign-in; open Matiks and sign in again, then click **Sync now** in the extension. No token copying is needed.

Keep **Chrome/Edge and the local app running**. The bridge cannot renew while the laptop/browser is off; it retries when they are running again. It is not a permanent API key. It currently pairs only with `localhost`/`127.0.0.1`; it is not a Vercel/cloud bridge. No native refresh token is required for the browser bridge.

### Privacy and authentication limits

- The extension reads only your own Matiks `session` from Local Storage (or `auth-zustand-store` if needed). It does not read cookie values or passwords. The browser sends its existing Matiks cookies only to Matiks’s official refresh endpoints; the extension does not copy them.
- Access tokens are sent only to the paired local tracker. The extension keeps them in Chrome’s in-memory session storage; the tracker stores renewed credentials privately in `data/matiks-auth.json`. The server stores only a SHA-256 hash of the pairing key.
- The tracker’s Matiks operations are read-only. Matiks currently requires authorization for account and streak queries; a username alone does not grant access. The app shows an explicit error and never fabricates data.
- If Matiks changes or rejects its browser refresh flow, sign in again and retry. No real authenticated Matiks account was available to verify this in the development environment; the included extension smoke test uses mocked Matiks responses.
- Never share tokens, pairing codes, passwords, or screenshots containing secrets. Do not put credentials in frontend `VITE_` variables or commit `.env`.

## Optional configuration

Copy `.env.example` to `.env` only if needed. Do not name it `.env.txt`.

| Variable                                                 | Purpose                                                                                                           |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `PORT`                                                   | Local port; default `3000`.                                                                                       |
| `MONGODB_URI`                                            | Optional MongoDB connection string. Leave empty for local embedded MongoDB/JSON fallback.                         |
| `MATIKS_USERNAMES`                                       | Optional comma-separated real Matiks usernames; `MATIKS_USERNAME` is a single-account alias.                      |
| `MATIKS_ACCESS_TOKEN`                                    | Optional manual access token from your own Matiks browser. Not needed when using the bridge.                      |
| `MATIKS_REFRESH_TOKEN`                                   | Optional native refresh credential if you legitimately have one. The web `session` is not a native refresh token. |
| `MATIKS_WORKSPACE_ID`                                    | Optional restriction for server-configured credentials to one workspace ID.                                       |
| `MATIKS_SYNC_INTERVAL_SECONDS`                           | Polling interval, 15–3600 seconds; default `60`.                                                                  |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Optional stable keys for deployed push notifications. Local keys are generated automatically.                     |

For manual access, sign in to Matiks, open **F12 → Application → Local Storage → https://matiks.com**, and locate `session`. If absent, check `auth-zustand-store` → `state.session`. Copy only the token value, not cookies or the whole storage object; omit the `Bearer ` prefix. Restart after changing `.env`. Without the bridge or a legitimate native refresh credential, an access token can expire again.

## Features

- Read-only Matiks sync; no manual completion/history editing.
- Current and longest streaks when returned; explicit today done/pending/unknown.
- Search, filter, sort and track real usernames; cached real data is retained when sync fails.
- Weekly activity and 12-week heatmap use only known Matiks dates.
- Inclusive date-range and current-streak calculators; quick goals: **50, 100, 200, 365, 700 days**.
- Leaderboard, light/dark themes, JSON export, and optional browser push reminders.
- Local workspace ID in browser storage; no login/signup or cross-device account sync.

Notifications require browser permission, a running backend, and a running browser/device. The website tab can be closed, but a shut-down PC cannot send reminders. HTTPS is required outside localhost; iPhone support depends on installing to the Home Screen.

## Project layout

```text
server.js                 Local entrypoint and shutdown/watchdog
server/app.js             Express app and API wiring
server/routes/            Bridge, workspace and push routes
server/auth.js            Credential and pairing persistence
server/storage.js         MongoDB + atomic local JSON storage
server/sync.js            Read-only Matiks sync and scheduling logic
server/push.js            Web Push and reminders
server/matiks.js          Matiks GraphQL adapter
src/App.jsx               Dashboard shell and navigation
src/components/           Reusable UI and bridge setup
src/pages/                Calculator, activity, leaderboard, reminders
src/lib/                  Workspace cache and streak calculations
browser-bridge/           Optional Chrome/Edge extension
scripts/                  Windows launcher and smoke tests
tests/                    Unit and API integration tests
```

## Tests and troubleshooting

```bash
npm test
npm run build
npm run format:check
npm run test:ui
npm run test:bridge
```

The UI smoke test expects the dev server on port 3000. The bridge smoke test loads the unpacked extension in Chromium and uses mocked Matiks and tracker responses. It verifies temporary tab creation/cleanup, preservation of user-opened tabs, and sign-out handling. Optional UI screenshots: set `MATIKS_SMOKE_SCREENSHOTS=1`.

- If setup fails, check `.runtime/server.out.log` and `.runtime/server.err.log`.
- If the extension says the tracker is unavailable, start `start.bat` and check the URL/port in the setup code.
- If the extension says pairing was rejected, generate a new setup code and reconnect.
- If Matiks signs you out, sign in on Matiks again. You do not need to copy a token.
- After replacing the project ZIP, reload the unpacked extension in `chrome://extensions` / `edge://extensions` if it was already installed.

This package is for local use. No Vercel deployment was performed. The current Express scheduler, local files, and localhost-only bridge cannot be deployed unchanged to Vercel.
