# Roku Pack

Record a gym workout by voice or with a form, and see your friends' workouts. Each entry is kept on the phone first, then sent to a small Google Apps Script web app that stores everyone's workouts in one spreadsheet (**Roku Pack DB**) in the owner's Drive. Design: [`docs/design.md`](docs/design.md); architecture: [`docs/architecture.md`](docs/architecture.md).

## Run locally

```bash
nvm use               # Node 24 from .nvmrc; Expo needs Node 22.13 or later
npm install
cp .env.example .env   # then put the OAuth client ID and the web app URL in .env
npm run web            # opens http://localhost:8081/
```

The dev server serves the app at the root. The `/roku-pack` base path is used only by the web export.

The dev server listens on `127.0.0.1` only (`--localhost`), so nobody else on your network can reach it. To try it from a phone on the same Wi-Fi, run `npx expo start --web --lan` on purpose, and stop it when done.

Tests and type check:

```bash
npm test
npx tsc --noEmit
```

Google sign-in only works on origins listed in the OAuth client (see below), so add `http://localhost:8081` there for local use.

## Try it without Google (demo mode)

For local testing before the backend exists. Demo mode runs the same script logic against a fake spreadsheet kept in the browser, with a few fake friends, and keeps its data apart from real data.

1. `nvm use`, then `npm run web:demo`. Every screen shows a **Demo mode** label.
2. Tap **Sign in (demo)**. No Google window opens; you are a fake member.
3. Save a few notes and open **History** and **Friends**. They are still there after a page reload. Friends shows your posts ("You") among the fake friends'.
   - Log has **Voice | Form**. Voice needs a browser with speech recognition, e.g. desktop Chrome (it asks for the microphone); elsewhere it shows a text box. Form entries also fill the fake sheet's `sets` tab.
4. Offline: in DevTools > Network, choose **Offline**, then save. The note shows "waiting to sync". Go back online and it is sent.
5. The demo panel on the Log screen:
   - **Expire sign-in**: the next save shows **Sign in again**. The first sign-in after this is refused once on purpose, as when Google turns down a new sign-in; tap **Sign in again** and it works.
   - **Remove me from members**: the next request shows the "not on the friends list" message, as for a removed friend.
   - **Fail next send**: the next save shows "Could not sync, will retry." Reading the sheet (e.g. opening History) does not use it up.

Demo mode is on only in a development build with `EXPO_PUBLIC_DEMO_MODE=true`, which only `npm run web:demo` sets. `npm run web`, the export and the deploy workflow do not set it.

## Backend setup (owner, once)

The backend is `backend/Code.js` (Apps Script). It refuses every request without a valid Google sign-in for this app's client ID **and** an email listed in `members`. Do these steps in order; do not add any members or data before step 8.

1. **Google Cloud: OAuth client.** In a Google Cloud project, set up the OAuth consent screen with only `openid`, `email` and `profile` (no Drive or Sheets scopes). While the app is in "testing", add each friend as a test user. Create an **OAuth client ID** of type **Web application**, with Authorised JavaScript origins `https://<github-user>.github.io` and `http://localhost:8081`. No Google APIs need to be enabled.
2. **Spreadsheet.** In your Google Drive, create an empty spreadsheet named **Roku Pack DB**.
3. **Script.** In the spreadsheet: **Extensions > Apps Script**. Replace `Code.gs` with the contents of `backend/Code.js`. In **Project Settings**, tick "Show appsscript.json", then replace `appsscript.json` with `backend/appsscript.json`.
4. **Client ID.** In **Project Settings > Script Properties**, add `GOOGLE_CLIENT_ID` = the OAuth client ID from step 1. Without it, the script refuses everything.
5. **Tabs.** In the editor, choose the function `setup` and **Run** it once (allow the requested access). It creates the `members`, `workouts` and `sets` tabs with their headers.
6. **Deploy.** **Deploy > New deployment > Web app**: Execute as **Me**, Who has access **Anyone**. Copy the web app URL (it ends in `/exec`). "Anyone" is needed so browsers can call it; the script does the checking.
7. **Check that anonymous calls are refused, before adding data.** Each of these must print `"ok":false` with the error shown, and nothing else:

   ```bash
   URL='https://script.google.com/macros/s/…/exec'
   curl -sL -H 'Content-Type: text/plain' -d '{"action":"whoami"}' "$URL"                        # "error":"unauthenticated"
   curl -sL -H 'Content-Type: text/plain' -d '{"action":"feed","idToken":"not-a-token"}' "$URL"  # "error":"unauthenticated"
   curl -sL -H 'Content-Type: text/plain' -d '{"action":"history"}' "$URL"                       # "error":"unauthenticated"
   curl -sL "$URL"                                                                               # "error":"unknown_action"
   ```

   If any of them returns `"ok":true` or data, stop: undeploy (**Deploy > Manage deployments > Archive**) and fix it first.
8. **Members.** Only now, add rows to `members`: `email` (the friend's Google account), `display_name` (shown in the feed), `joined_at` (e.g. `2026-12-12`). Add yourself first, sign in, and check the app works. Tell friends that the owner of the spreadsheet can read everyone's workouts.
9. **Removing a friend.** Delete their `members` row. Their next request is refused, and their workouts leave the feed; their rows stay in the sheet until you delete them.
10. **Updating the script later.** Paste the new `Code.js`, then **Deploy > Manage deployments > Edit > Version: New version**. This keeps the same URL.

## App configuration

The app reads two public values at build time:

| Value | Local (`.env`) | Deploy (GitHub repository variable) |
|---|---|---|
| OAuth client ID | `EXPO_PUBLIC_GOOGLE_CLIENT_ID` | `GOOGLE_CLIENT_ID` |
| Web app URL | `EXPO_PUBLIC_ROKU_API_URL` | `ROKU_API_URL` |

Neither is a secret; the script's checks are what keep data private.

## Deploy

The repository must be named `roku-pack`: the Pages URL and the app's base path (`experiments.baseUrl` in `app.json`, and `public/manifest.json`) both use `/roku-pack`.

`.github/workflows/deploy.yml` tests, builds the web export with the service worker (`npm run export:web`), and deploys `dist/` to GitHub Pages at `https://<github-user>.github.io/roku-pack/` on every push to `main`.

One-time setup: **Settings > Pages > Source: GitHub Actions**, and set the `GOOGLE_CLIENT_ID` and `ROKU_API_URL` repository variables (**Settings > Secrets and variables > Actions > Variables**).

To try the same output locally, export it and serve `dist/` under `/roku-pack/`:

```bash
npm run export:web
site=$(mktemp -d) && cp -R dist "$site/roku-pack"
python3 -m http.server 8080 --bind 127.0.0.1 --directory "$site"   # open http://localhost:8080/roku-pack/
```

Google sign-in there needs `http://localhost:8080` in the OAuth client's origins.
