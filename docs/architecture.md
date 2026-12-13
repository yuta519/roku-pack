# Roku Pack: Current Architecture

| Status | Last updated | Code at |
|---|---|---|
| Current (v1.2) | 2026-12-12 | `db819f9` |

## In one sentence

Roku Pack has **no backend of its own**. It is a static web app (PWA) on GitHub Pages. Each user's phone talks straight to Google, and each user's own Google Sheet in their own Google Drive acts as the database.

## The pieces

```mermaid
flowchart LR
  subgraph Phone["Friend's phone (browser / home-screen app)"]
    UI["Screens<br/>Sign in · Log (Voice | Form) · History"]
    OB["Outbox<br/>(browser storage)"]
    SW["Service worker<br/>(offline copy of the app)"]
    SR["Browser speech recognition"]
  end

  GH["GitHub Pages<br/>yuta519.github.io/roku-pack<br/>(static files only)"]
  GIS["Google sign-in<br/>(Identity Services)"]
  DRIVE["Google Drive API"]
  SHEETS["Google Sheets API"]
  SHEET[("User's own sheet<br/>Roku Pack Workout Log<br/>tabs: workouts, sets")]
  SPEECH["Google (Chrome) or Apple (Safari)<br/>speech service"]

  GH -- "app files (HTML, JS, icons)" --> SW
  UI -- "sign in, drive.file only" --> GIS
  UI --> OB
  OB -- "send rows" --> SHEETS
  UI -- "find / create sheet, trash check" --> DRIVE
  UI -- "read rows (History, last time)" --> SHEETS
  SHEETS --> SHEET
  DRIVE --> SHEET
  SR -- "audio, only while the mic is held" --> SPEECH
```

| Piece | What it does | Where it runs |
|---|---|---|
| GitHub Pages | Serves the app's files. Holds no user data. | GitHub |
| Service worker | Keeps a copy of the app files so the app opens with no signal. Never caches Google calls or data. | Phone |
| Google sign-in | Gives the app a 1-hour access token with the `drive.file` permission: only files this app created. | Google, in a popup |
| Outbox | Every Save goes here first, then is sent in order. Survives offline and app restarts. | Phone (browser storage) |
| Google Drive API | Finds or creates the user's sheet; checks it is not in the trash. | Google |
| Google Sheets API | Adds rows; reads rows for History and "last time". | Google |
| User's sheet | The only database. One per user, in their own Drive. | User's Google Drive |
| Speech recognition | Turns held-mic audio into text. Built into the browser. | Google or Apple |

There is **no server, no database and no account system of ours**. The owner never sees anyone's data.

## The data

One Google Sheet per user, named **Roku Pack Workout Log**:

| Tab | One row per | Columns |
|---|---|---|
| `workouts` | Saved note (voice or form) | `id`, `date`, `raw_text`, `created_at` |
| `sets` | Set from a form entry | `entry_id` (= `workouts.id`), `exercise`, `set`, `reps`, `weight_kg` |

Text is written with `RAW`, so nothing typed or spoken ever becomes a formula.

On the phone (browser storage, per device):

| Key | Holds |
|---|---|
| `roku-pack.token` | The Google access token and its expiry (about 1 hour) |
| `roku-pack.sheetId` | Which sheet this phone writes to |
| `roku-pack.outbox` | Notes not yet in the sheet |
| Log preferences | Voice or Form, and EN or 日本語 |

Demo mode (local development only) uses separate `demo.` keys and a fake sheet in browser storage; it is never in the published app.

## Main flows

### First sign-in

```mermaid
sequenceDiagram
  participant U as User
  participant A as App
  participant G as Google sign-in
  participant D as Drive API
  participant S as Sheets API
  U->>A: Tap "Sign in with Google"
  A->>G: Ask for a token (drive.file)
  G-->>A: Access token (1 hour)
  A->>D: Find "Roku Pack Workout Log" made by this app
  alt Found
    D-->>A: Sheet id
  else Not found
    A->>S: Create sheet with workouts + sets tabs
    S-->>A: Sheet id
  end
  A->>A: Store sheet id, open Log
```

### Save and sync

```mermaid
sequenceDiagram
  participant U as User
  participant O as Outbox (phone)
  participant D as Drive API
  participant S as Sheets API
  U->>O: Save (voice lines or form)
  Note over O: Stored on the phone first: "Saved"
  O->>D: Is the sheet still there (not in trash)?
  O->>S: Read ids already in the sheet
  loop Each waiting entry, oldest first
    alt Form entry
      O->>S: Append its sets rows (skip if already there)
    end
    O->>S: Append the workouts row (skip if id already there)
    O->>O: Remove entry from the outbox
  end
```

- Sync runs after each Save, when Log opens, when the app comes back to the screen, and when the phone comes back online.
- The `workouts` row is written **last**. It marks the entry as fully saved, so a retry after a lost reply or a half-done send never loses or doubles a set.
- Offline, entries just wait ("N waiting to sync"). An expired token shows "Sign in again"; a deleted sheet shows "Sheet missing. Create a new one?"

### Reading (History and "last time")

When Log or History opens, and after a successful sync, the app reads the `workouts` and `sets` tabs once and keeps them in memory. History groups them by day; Form looks up the last time an exercise was done. Entries still in the outbox are added on top.

## Deploy

```mermaid
flowchart LR
  P["git push to main"] --> B["GitHub Actions: build job<br/>npm ci · tsc · tests · expo export · add service worker"]
  B --> DP["deploy job<br/>GitHub Pages"]
  V["Repo variable GOOGLE_CLIENT_ID"] -. "built into the app" .-> B
```

- The build job has read-only access; only the deploy job can publish.
- The actions are pinned to exact commits, and run on Node 24.
- The Google client ID is public by design; it only works from the allowed origins in Google Cloud.

## Limits of this design

| Limit | Why |
|---|---|
| Sign-in lasts about an hour, then Save asks Google again | The browser token flow gives no refresh token without a server. |
| No sharing between friends | Each user's data is only in their own Drive. |
| Voice needs a signal | Speech is turned into text by Google or Apple online. |
| Each phone has its own outbox and settings | Nothing is stored centrally. |
| Shares the `yuta519.github.io` origin with the owner's personal site | GitHub Pages user sites share one origin; see the security notes in `progress.md`. |

## Code map

| Part | Files |
|---|---|
| Sign-in (web only) | `src/auth.ts` |
| Online state, speech (web only) | `src/connectivity.ts`, `src/speech.ts` |
| Google calls | `src/sheets-client.ts` |
| Outbox | `src/outbox.ts` |
| Wiring, sync, reads | `src/services.ts` |
| Screens | `src/app/index.tsx`, `src/app/(tabs)/log.tsx`, `src/app/(tabs)/history.tsx` |
| Log parts | `src/log/` |
| Theme | `src/theme.ts`, `src/styles.ts` |
| Offline copy, PWA tags | `scripts/add-service-worker.mjs` |
| Deploy | `.github/workflows/deploy.yml` |
| Demo mode | `src/demo/` |

Related: [[design]] (what each version does and why), [[plan]], [[progress]].
