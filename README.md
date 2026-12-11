# Roku Pack

Record a gym workout as one free-text note. Each entry is kept on the phone first, then added as a row to the user's own Google Sheet (`Roku Pack Workout Log`). Design: [`docs/design.md`](docs/design.md).

## Run locally

```bash
nvm use               # Node 24 from .nvmrc; Expo needs Node 22.13 or later
npm install
cp .env.example .env   # then put your OAuth client ID in .env
npm run web            # opens http://localhost:8081/
```

The dev server serves the app at the root. The `/roku-pack` base path is used only by the web export.

Tests and type check:

```bash
npm test
npx tsc --noEmit
```

Google sign-in only works on origins listed in the OAuth client (see below), so add `http://localhost:8081` there for local use.

## Try it without Google (demo mode)

For local testing before you have a client ID. Demo mode uses a fake Google sheet kept in the browser, and keeps its data apart from real data.

1. `nvm use`, then `npm run web:demo`. Every screen shows a **Demo mode** label.
2. Tap **Sign in with Google**. No Google window opens; a fake sheet is connected.
3. Save a few notes and open **History**. They are still there after a page reload.
   - Log has **Voice | Form**. Voice needs a browser with speech recognition, e.g. desktop Chrome (it asks for the microphone); elsewhere it shows a text box. Form entries also fill the fake sheet's `sets` tab.
4. Offline: in DevTools > Network, choose **Offline**, then save. The note shows "waiting to sync". Go back online and it is sent.
5. The demo panel on the Log screen:
   - **Expire sign-in**: the next save shows **Sign in again**. The first sign-in after this is refused once on purpose, as when Google turns down a new sign-in; tap **Sign in again** and it works.
   - **Delete sheet**: the next save shows "Sheet missing. Create a new one?"
   - **Fail next send**: the next save shows "Could not sync, will retry." Reading the sheet (e.g. opening History) does not use it up.

Demo mode is on only in a development build with `EXPO_PUBLIC_DEMO_MODE=true`, which only `npm run web:demo` sets. `npm run web`, the export and the deploy workflow do not set it.

## OAuth client ID

The app reads the client ID from `EXPO_PUBLIC_GOOGLE_CLIENT_ID` at build time. It is not a secret, but it is not stored in the repo.

1. In Google Cloud, enable the **Google Drive API** and **Google Sheets API**.
2. Set up the OAuth consent screen with the scope `https://www.googleapis.com/auth/drive.file` only, and add each friend as a test user.
3. Create an **OAuth client ID** of type **Web application**. Authorised JavaScript origins: `https://<github-user>.github.io` and `http://localhost:8081`.
4. Put the client ID in `.env` for local use, and in the GitHub repository variable `GOOGLE_CLIENT_ID` for deploys.

## Deploy

The repository must be named `roku-pack`: the Pages URL and the app's base path (`experiments.baseUrl` in `app.json`, and `public/manifest.json`) both use `/roku-pack`.

`.github/workflows/deploy.yml` tests, builds the web export with the service worker (`npm run export:web`), and deploys `dist/` to GitHub Pages at `https://<github-user>.github.io/roku-pack/` on every push to `main`.

One-time setup: **Settings > Pages > Source: GitHub Actions**, and set the `GOOGLE_CLIENT_ID` repository variable.

To try the same output locally, export it and serve `dist/` under `/roku-pack/`:

```bash
npm run export:web
site=$(mktemp -d) && cp -R dist "$site/roku-pack"
python3 -m http.server 8080 --bind 127.0.0.1 --directory "$site"   # open http://localhost:8080/roku-pack/
```

Google sign-in there needs `http://localhost:8080` in the OAuth client's origins.
