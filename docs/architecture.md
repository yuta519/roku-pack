# Roku Pack: Current Architecture

| Status | Last updated | Code at |
|---|---|---|
| Current (v3.0) | 2026-12-15 | v3.0 commits |

## In one sentence

Roku Pack is a static web app (PWA) on GitHub Pages. Phones talk to **one Google Apps Script web app**, which checks each caller's Google sign-in against a friends list and keeps everyone's Workouts (one per gym visit, Start → Finish) and a shared exercise catalog in **one spreadsheet in the owner's Drive**, used only as a database.

## The pieces

```mermaid
flowchart LR
  subgraph Phone["Friend's phone (browser / home-screen app)"]
    UI["Screens<br/>Sign in · Log (Start · Voice | Form · Finish) · History · Activity"]
    OB["Outbox: new exercises, finished Workouts<br/>(browser storage, per Google account)"]
    SW["Service worker<br/>(offline copy of the app)"]
    SR["Browser speech recognition"]
  end

  GH["GitHub Pages<br/>yuta519.github.io/roku-pack<br/>(static files only)"]
  GIS["Google sign-in<br/>(Identity Services, ID token:<br/>openid email profile)"]
  AS["Apps Script web app<br/>(runs as the owner)"]
  TI["Google tokeninfo<br/>(checks the ID token)"]
  DB[("Roku Pack DB<br/>tabs: members, exercises,<br/>workouts, sets, voice_notes")]
  SPEECH["Google (Chrome) or Apple (Safari)<br/>speech service"]

  GH -- "app files (HTML, JS, icons)" --> SW
  UI -- "sign in" --> GIS
  UI --> OB
  OB -- "addExercise, saveWorkout (POST, ID token)" --> AS
  UI -- "exercises, history, feed (POST, ID token)" --> AS
  AS -- "verify token" --> TI
  AS -- "members check, read, write" --> DB
  SR -- "audio, only while the mic is held" --> SPEECH
```

| Piece | What it does | Where it runs |
|---|---|---|
| GitHub Pages | Serves the app's files. Holds no user data. | GitHub |
| Service worker | Keeps a copy of the app files so the app opens with no signal. Never caches calls to the script. | Phone |
| Google sign-in | Gives the app an ID token (about 1 hour) for `openid email profile`. No Drive access. | Google |
| Open Workout | The Workout in progress: its start and what each Save added. Nothing is sent until Finish. | Phone (browser storage) |
| Outbox | New exercises and finished Workouts, sent in order. Kept per Google account. | Phone (browser storage) |
| Apps Script web app | The only backend. Verifies the token, checks `members`, then reads or writes. | Google, as the owner |
| Roku Pack DB | The only database. One spreadsheet in the owner's Drive. | Owner's Google Drive |
| Speech recognition | Turns held-mic audio into text. Built into the browser. | Google or Apple |
| Profile picture | The signed-in user's own Google picture (the token's `picture`), shown top right. | Google |

## The data

One spreadsheet, **Roku Pack DB**:

| Tab | One row per | Columns |
|---|---|---|
| `members` | Friend allowed in | `user_id` (our id, made by the script), `email`, `display_name`, `google_sub` (Google account id, fixed on first sign-in), `joined_at` |
| `exercises` | Exercise in the shared catalog | `id`, `category` (chest, back, legs, shoulders, arms, core, cardio, other), `name`, `created_by` (user_id), `created_at` |
| `workouts` | Gym visit, Start → Finish | `id`, `user_id`, `started_at`, `finished_at`, `date` |
| `sets` | Set in a Workout | `id`, `workout_id`, `exercise_id`, `position` (1..N in the Workout), `reps`, `weight_kg` |
| `voice_notes` | Voice note in a Workout | `id`, `workout_id`, `text`, `created_at` |

Every text cell is written with a leading `'`, so nothing typed or spoken becomes a formula or a date. The script maps the token's `sub` to a member's `user_id` and uses only that: History, retries and conflicts compare `workouts.user_id` with the caller's, and the feed shows a Workout only if its `user_id` is a current member's. Sets and voice notes with no `workouts` row (an interrupted save) are ignored by every read.

On the phone (browser storage, per device):

| Key | Holds |
|---|---|
| `roku-pack.idToken` | The Google ID token and its expiry (about 1 hour) |
| `roku-pack.user` | Who signed in last: Google account id, email, name, picture |
| `roku-pack.workout.<account>` | The open Workout, if any |
| `roku-pack.outbox.<account>` | New exercises and finished Workouts not yet sent |
| `roku-pack.outbox.<account>.failed` | Items the script refused for good ("Couldn't save") |
| `roku-pack.outbox.<account>.exerciseIds` | Exercise ids made on the phone → the script's canonical ids |
| `roku-pack.exercises.<account>` | The last loaded catalog, used offline |
| `roku-pack.notMember.<account>` | The last answer was "not on the friends list" |
| `roku-pack.feed.<account>` | The last loaded Activity feed, shown offline |
| Log preferences | Voice or Form, and EN or 日本語 |

Demo mode (local development only) runs the same script logic against a fake spreadsheet in browser storage, under separate `demo.` keys; it is never in the published app.

## Every request

```mermaid
sequenceDiagram
  participant A as App
  participant S as Apps Script
  participant T as Google tokeninfo
  participant D as Roku Pack DB
  A->>S: POST text/plain {action, idToken, …}
  alt No client ID or spreadsheet id configured
    S-->>A: {ok:false, error:"not_configured"}
  end
  S->>S: Read the token payload: our client ID, not expired? (no Google call yet)
  S->>T: Check the ID token (cached ≤ 5 min by hash)
  alt aud / iss / exp / email_verified wrong
    S-->>A: {ok:false, error:"unauthenticated"}
  end
  S->>D: Which member has this Google account (google_sub), or this email unclaimed?
  alt Not a member (or another Google account)
    S-->>A: {ok:false, error:"not_member"}
  end
  S->>D: Run the action (own rows, or members-only feed)
  S-->>A: {ok:true, …}
```

- The browser sends a `text/plain` body, so there is no CORS preflight; it follows the Apps Script redirect to the answer.
- The script never takes an email, a user, an owner or a spreadsheet id from the request body. It opens Roku Pack DB by the id `setup` saved in Script Properties (a web app cannot use its bound spreadsheet).
- A member's first sign-in records their Google account id (`google_sub`) and, if missing, makes their `user_id`; later requests must come from that same account. The owner clears `google_sub` to move a member to another Google account; their Workouts stay with their `user_id`.

## The session on the phone

```mermaid
flowchart LR
  AUTH["auth: who is signed in, token,<br/>generation (moves on with every<br/>sign-in, sign-out, denial)"]
  REQ["Each request<br/>captures account + token + generation<br/>before any await"]
  CHECK{"Same generation<br/>after the await?"}
  USE["Write state, remove from queue,<br/>save, show"]
  DROP["Drop the answer"]
  DENY["One denial handler:<br/>delete that account's saved feed and rows,<br/>mark it, invalidate the session"]
  SCREENS["Screens listen: clear private views,<br/>load again for the new session"]
  AUTH --> REQ --> CHECK
  CHECK -- yes --> USE
  CHECK -- no --> DROP
  REQ -- "not_member" --> DENY --> AUTH
  AUTH -. "changed" .-> SCREENS
```

- A refused token is cleared only if it is still the active one; a late `not_member` marks only the account that asked.
- While marked "not a member", reads answer that without asking the script; Sign in and Activity ↻ Refresh ask again quietly (with a valid token), and a member now goes straight to Log.

## Main flows

### Sign in

```mermaid
sequenceDiagram
  participant U as User
  participant A as App
  participant G as Google sign-in
  participant S as Apps Script
  U->>A: Tap the Google button
  A->>G: Ask for an ID token
  G-->>A: ID token (about 1 hour)
  A->>S: whoami
  alt Member
    S-->>A: display name
    A->>A: Open Log
  else Not a member
    S-->>A: not_member
    A->>A: "You're not on the Roku Pack friends list yet…"
  end
```

### A Workout

```mermaid
sequenceDiagram
  participant U as User
  participant W as Open Workout (phone)
  participant O as Outbox (phone)
  participant S as Apps Script
  participant D as Roku Pack DB
  U->>W: Start workout (works offline)
  loop Each Save
    U->>W: Voice lines → a voice note; Form → sets
  end
  opt + Add exercise
    U->>O: addExercise (new id made on the phone)
  end
  U->>O: Finish: the whole Workout
  loop Each waiting item, oldest first
    alt New exercise
      O->>S: addExercise
      S->>D: Reuse the same name in the category, or append
      S-->>O: canonical exercise (remembered if its id differs)
    else Workout
      O->>S: saveWorkout (exercise ids swapped for canonical ones)
      S->>S: Lock (one writer at a time)
      alt id already saved by this member
        S-->>O: ok (nothing written)
      else another member's id, or bad data
        S-->>O: conflict / bad_request
        O->>O: Move to "Couldn't save"
      else New
        S->>D: Delete sets and voice notes left by an interrupted save
        S->>D: Append sets and voice notes, flush
        S->>D: Append the workouts row last, flush
        S-->>O: ok
      end
    end
    O->>O: Remove the item from the outbox
  end
```

- Each drain uses one account's token snapshot and stops if another account signs in.
- Sync runs after Finish and after + Add exercise, when Log opens, when the app comes back to the screen, and when the phone comes back online.
- The open Workout is kept per account and survives a reload; after 12 hours Log asks "Finish or discard?".
- Offline, items wait ("N waiting to sync"). An expired sign-in is renewed quietly if Google allows; otherwise "Sign in again".

### Reading

- **Catalog**: `exercises` returns the whole catalog; Log reads it when it opens and keeps a copy for offline use. Exercises still waiting to be sent are shown too.
- **History and "last time"**: `history` returns only the caller's own Workouts as cards. Log reads them when it opens and after each successful sync, and keeps them in memory for that account. Last time is per exercise id.
- **Activity**: `feed` returns up to 50 Workouts of current members, newest Start first, by display name, with a cursor for "Load more". The last copy is saved on the phone and shown offline.
- Each read remembers the account it was asked for; an answer for an account that is no longer signed in is dropped.
- **Not a member**: the app deletes that account's saved feed, forgets its rows, and shows only the message with "Use another Google account".

## Deploy

```mermaid
flowchart LR
  P["git push to main"] --> B["GitHub Actions: build job<br/>npm ci · tsc · tests · expo export · add service worker"]
  B --> DP["deploy job<br/>GitHub Pages"]
  V["Repo variables GOOGLE_CLIENT_ID, ROKU_API_URL"] -. "built into the app" .-> B
  AS["backend/ (Apps Script)"] -. "pasted and deployed by the owner" .-> W["Apps Script web app"]
```

- The build job has read-only access and keeps no Git credentials; only the deploy job can publish.
- The actions are pinned to exact commits, and run on Node 24.
- The client ID and the web app URL are public by design. The script refuses every caller who is not a signed-in member.
- The Apps Script code is deployed by hand from `backend/` (see the README); the GitHub workflow does not deploy it.

## Limits of this design

| Limit | Why |
|---|---|
| Each call takes about 1–3 s | Apps Script start-up and the spreadsheet; the outbox hides it for saves. |
| The owner can read everyone's data | It is the owner's spreadsheet. Friends are told. |
| Sign-in lasts about an hour | ID tokens expire; quiet renewal works only when Google allows it. |
| Voice needs a signal | Speech is turned into text by Google or Apple online. |
| Shares the `yuta519.github.io` origin with the owner's personal site | GitHub Pages user sites share one origin; see the security notes in `progress.md`. |

## Code map

| Part | Files |
|---|---|
| Backend (Apps Script) | `backend/Code.js`, `backend/appsscript.json` |
| Sign-in (web only) | `src/auth.ts`, `src/ui/GoogleSignInButton.tsx` |
| Online state, speech (web only) | `src/connectivity.ts`, `src/speech.ts` |
| Calls to the script | `src/api-client.ts` |
| Outbox | `src/outbox.ts` |
| Open Workout | `src/current-workout.ts` |
| Categories, limits | `src/categories.ts`, `src/limits.ts` |
| Wiring, sync, reads | `src/services.ts` |
| Screens | `src/app/index.tsx`, `src/app/(tabs)/log.tsx`, `src/app/(tabs)/history.tsx`, `src/app/(tabs)/activity.tsx` |
| Log parts | `src/log/` |
| Workout cards (History, Activity) | `src/cards.ts`, `src/ui/WorkoutCard.tsx` |
| Account menu | `src/ui/AccountMenu.tsx` |
| Theme | `src/theme.ts`, `src/styles.ts` |
| Offline copy, PWA tags | `scripts/add-service-worker.mjs` |
| Deploy | `.github/workflows/deploy.yml` |
| Demo mode | `src/demo/` |

Related: [[design]] (what each version does and why), [[plan]], [[progress]].
