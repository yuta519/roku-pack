# Setup & operations

Detailed setup for Roku Pack. For the short version, see the [README](../README.md).

## Dev environment

With [Nix](https://nixos.org/download/) (flakes on) and [direnv](https://direnv.net/), the dev shell gives the right Node (24, from nixpkgs-unstable) and git:

```bash
git clone <repo-url> roku-pack && cd roku-pack
direnv allow      # loads the shell from flake.nix (.envrc: use flake); or run `nix develop`
npm ci
npm test
npm run web:demo  # the app with a fake backend, no Google setup needed
```

- The shell is defined for Apple silicon Macs and 64-bit Linux (x86_64, aarch64). nixpkgs-unstable no longer supports Intel Macs; use nvm there.
- Without Nix, nvm still works: `nvm use` reads `.nvmrc` (24). Expo needs Node 22.13 or later.
- `.env` is not in the repo: copy `.env.example` and fill in the OAuth client ID and the web app URL (see "Backend setup" and "App configuration"). Demo mode needs neither.
- The dev server serves the app at the root; the `/roku-pack` base path is used only by the web export.

## Demo mode

For local testing before the backend exists. Demo mode runs the same script logic against a fake spreadsheet kept in the browser, with a few fake friends, and keeps its data apart from real data.

1. `nvm use`, then `npm run web:demo`. Every screen shows a **Demo mode** label.
2. Tap **Sign in (demo)**. No Google window opens; you are a fake member.
3. Tap **Start workout**, save a voice note and some sets (Form: pick a category, then an exercise, or **+ Add exercise**), then **Finish**. Open **History** and **Activity**: the Workout is one card, and Activity shows it ("You") among the fake friends'. A reload keeps everything, an open Workout included.
   - Log has **Voice | Form**. Voice needs a browser with speech recognition, e.g. desktop Chrome (it asks for the microphone); elsewhere it shows a text box.
4. Offline: in DevTools > Network, choose **Offline**, then add an exercise and Finish. Log shows "waiting to sync". Go back online and both are sent, the exercise first.
5. The demo panel on the Log screen:
   - **Expire sign-in**: the next save shows **Sign in again**. The first sign-in after this is refused once on purpose, as when Google turns down a new sign-in; tap **Sign in again** and it works.
   - **Remove me from members**: the next request shows the "not on the friends list" message and "Use another Google account", as for a removed friend; **Add me back** undoes it.
   - **Fail next send**: the next save shows "Could not sync, will retry." Reading (e.g. opening History) does not use it up.
   - **Switch demo account**: signs in as a second fake member on the same phone. Unsaved drafts are cleared, and each account keeps its own queue and data.

Demo mode is on only in a development build with `EXPO_PUBLIC_DEMO_MODE=true`, which only `npm run web:demo` sets. `npm run web`, the export and the deploy workflow do not set it.

## Backend setup (owner, once)

The backend is `backend/Code.js` (Apps Script). It refuses every request without a valid Google sign-in for this app's client ID **and** an email listed in `members`. Do these steps in order; do not add any members or data before step 9.

1. **Google Cloud: OAuth client for friends.** In a Google Cloud project, set up the OAuth consent screen with only `openid`, `email` and `profile` (no Drive or Sheets scopes). While the app is in "testing", add each friend as a test user. Create an **OAuth client ID** of type **Web application** with only one Authorised JavaScript origin: `https://<github-user>.github.io`. No Google APIs need to be enabled.
   - **For local testing**, use a **separate** Google Cloud project with its own OAuth client (origin `http://localhost:8081`) and only yourself as test user. The backend accepts one client ID, so that client works only with a separate test copy of the spreadsheet and script (steps 2–6 again, with the local client ID); never point it at the friends' data. Demo mode (`npm run web:demo`) needs none of this.
2. **Spreadsheet.** In your Google Drive, create an empty spreadsheet named **Roku Pack DB**.
3. **Script.** In the spreadsheet: **Extensions > Apps Script**. Replace `Code.gs` with the contents of `backend/Code.js`. In **Project Settings**, tick "Show appsscript.json", then replace `appsscript.json` with `backend/appsscript.json`.
4. **Client ID.** In **Project Settings > Script Properties**, add `GOOGLE_CLIENT_ID` = the friends' OAuth client ID from step 1. Without it, the script refuses everything.
5. **Setup.** In the editor, choose the function `setup` and **Run** it once. Google shows "Google hasn't verified this app": this is expected for your own script. Choose **Advanced > Go to … (unsafe) > Allow**. The script asks to see and edit spreadsheets (it opens Roku Pack DB by its id; a web app cannot use "the bound spreadsheet") and to connect to an external service (Google's token check). `setup` saves the spreadsheet's id as the Script Property `DB_SPREADSHEET_ID` and creates the `members`, `exercises`, `workouts`, `sets` and `voice_notes` tabs with their headers. **If you ran an earlier version's `setup` on this spreadsheet, delete its tabs first** (version 3.0 changes every tab; there is no migration). Without `DB_SPREADSHEET_ID`, the script refuses everything.
6. **Deploy.** **Deploy > New deployment > Web app**: Execute as **Me**, Who has access **Anyone**. Copy the web app URL (it ends in `/exec`). "Anyone" is needed so browsers can call it; the script does the checking.
7. **Check that anonymous calls are refused, before adding data.** Each of these must print `"ok":false` with the error shown, and nothing else:

   ```bash
   URL='https://script.google.com/macros/s/…/exec'
   curl -sL -H 'Content-Type: text/plain' -d '{"action":"whoami"}' "$URL"                        # "error":"unauthenticated"
   curl -sL -H 'Content-Type: text/plain' -d '{"action":"feed","idToken":"not-a-token"}' "$URL"  # "error":"unauthenticated"
   curl -sL -H 'Content-Type: text/plain' -d '{"action":"history"}' "$URL"                       # "error":"unauthenticated"
   curl -sL -H 'Content-Type: text/plain' -d '{"action":"exercises"}' "$URL"                     # "error":"unauthenticated"
   curl -sL "$URL"                                                                               # "error":"unknown_action"
   ```

   If any of them returns `"ok":true` or data, stop: undeploy (**Deploy > Manage deployments > Archive**) and fix it first.
8. **App.** Set the repository variables `GOOGLE_CLIENT_ID` and `ROKU_API_URL`, set Pages to "GitHub Actions", and deploy the app (see "Deploy"). Open it and **sign in with a Google account that is a test user (step 1) but not in `members`** (members is still empty): you must see "You're not on the Roku Pack friends list yet. Ask the group owner to add you." and nothing else. (An account that is not a test user gets Google's own "Access blocked" page instead, before the app is reached.)
9. **Members.** Only now, add rows to `members`: leave `user_id` empty, then `email`, `display_name` (shown in Activity), leave `google_sub` empty, and `joined_at` (e.g. `2026-12-15`). The script fills in `user_id` on the member's first sign-in (or when you run `setup` again). Use the **exact address shown in the friend's Google account** (Google Account > Personal info > Email). Add yourself first. On each member's first sign-in, the script records their Google account id in `google_sub`; after that only that Google account can use the row, so a recycled email address cannot take over. To move a friend to another Google account, change their `email` to the new account's address and clear `google_sub`: their next sign-in with the new account records it, and their Workouts stay with them (they belong to `user_id`). Never copy a `user_id` to another row: a `user_id` must be on one row only, and rows sharing one (or with a `user_id` the script did not make) cannot sign in; `setup` lists them. Tell friends that the owner of the spreadsheet can read everyone's workouts.
10. **Smoke check after deploy.** Signed in as yourself: Start a workout, save the voice (or typed) note `=1+1`, add the exercise `=2+2` under Other and save a set of it with **62.5 kg**, then Finish. In the spreadsheet, `voice_notes` shows `=1+1` and `exercises` shows `=2+2` as text (not numbers), and `sets` shows 62.5 as a number. History and Activity show one card with both.
11. **Pausing or removing a friend.** To pause someone, clear their `email`: their next request is refused, their Workouts leave Activity, and the row keeps their `user_id`, so putting the address back restores everything. Deleting the row also refuses them, but loses the link to their Workouts; if you add them again later, put their old `user_id` back in the new row. Their rows stay in the sheet until you delete them.
12. **Updating the script later.** Paste the new `Code.js`, then **Deploy > Manage deployments > Edit > Version: New version**. This keeps the same URL. If a new version adds columns, run `setup` again (it keeps the data and rewrites the headers; it also creates the `SESSION_SECRET` script property used for backend sessions). If a new version changes `oauthScopes` in `appsscript.json`, running `setup` asks for permission again; allow it as in step 5. Or automate it with clasp (below) so pushes to `main` deploy the backend.

Signing in with Google once exchanges for a 30-day backend session token (sliding renewal), so the Google button should rarely appear after that. Deleting the `SESSION_SECRET` script property and running `setup` again revokes every session.

## Automated backend deploy (clasp)

`.github/workflows/deploy-backend.yml` pushes `backend/` to Apps Script with [clasp](https://github.com/google/clasp) and updates the existing web-app deployment in place (same `/exec` URL) whenever `backend/**` changes on `main`. One-time setup, as the script owner:

1. Enable the Apps Script API: <https://script.google.com/home/usersettings> → **Google Apps Script API: On**.
2. Locally: `npm install -g @google/clasp@3`, then `clasp login` (opens a browser; sign in as the script owner). This writes `~/.clasprc.json`.
3. Get the ids: in the Apps Script editor, **Project Settings** shows the **Script ID**; `clasp deployments` (in a folder with `backend/.clasp.json`, see `backend/.clasp.json.example`) lists deployment ids — take the web app's (the one whose URL is the app's `ROKU_API_URL`).
4. In GitHub (**Settings > Secrets and variables > Actions > Secrets**) add:
   - `CLASPRC_JSON` — the whole contents of `~/.clasprc.json`. **This is a live OAuth credential for your Google account: never commit it.** Rotate by running `clasp login` again and updating the secret.
   - `CLASP_JSON` — `{"scriptId":"<Script ID>","rootDir":"."}`.
   - `CLASP_DEPLOYMENT_ID` — the web-app deployment id from step 3.
5. Push a `backend/` change (or run the workflow manually) and check the Actions run. If a secret is missing, the job fails with a message naming it — only on backend changes, so other pushes are unaffected.

Note: clasp pushes `backend/Code.js` as `Code.gs` and `backend/appsscript.json` as the manifest; both are clasp-ready as-is. New columns or script properties still need one `setup` run in the editor after the deploy that introduces them.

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
