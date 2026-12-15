# Roku Pack: Design (version 1)

| Status | Last updated |
|---|---|
| Version 2.0 built; version 3.0 approved | 2026-12-15 |

> **Replaced in version 2.0:** the per-user sheet design below ("each user's own Google Sheet", `drive.file`, Drive/Sheets calls from the browser) is replaced by one shared spreadsheet behind an Apps Script web app. See "Version 2.0" at the end. The earlier sections stay as the record of what was built and why.

> **Replaced in version 3.0:** version 2.0's data model (one row per note, free-text exercise names) is replaced by Workouts with Start/Finish and a shared exercise catalog. See "Version 3.0" at the end.

## Problem

My friends and I (all Japanese, living in Toronto, met in Toronto and Vancouver) want to record gym workouts. Most apps make you tap through forms for every set, which is slow at the gym. We want to say or type one quick note and be done.

## Goal of version 1

Record a workout as free text (typed, or spoken with the keyboard mic) in seconds, and keep it safe in each user's own Google Sheet.

Later, AI will turn the free text into exercises, sets, weight and reps. Version 1 only has to keep the raw text so this can be done later, including for old entries.

## Users

Me and a few friends. No public release. Both iPhone and Android.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| App type | PWA (web app added to the home screen) | $0 on both iPhone and Android. Native iOS sharing needs the $99/yr Apple account. |
| Framework | Expo (React Native, TypeScript), web output | The same code becomes the native app later; only sign-in changes. |
| Data | Each user's own Google Sheet, in their Google Drive | No server and no bill; I never hold my friends' data. |
| Google permission | `drive.file` only | The app sees only the sheet it created, not the user's whole Drive. |
| Sign-in | Google Identity Services (browser) | Works in a static web app with no server. |
| Hosting | GitHub Pages | Free, static, HTTPS; the code is already on GitHub. |
| Voice | The phone keyboard's mic button | Built in on iOS and Android; no extra code. |

## Use-case details

1. A friend opens the Roku Pack link and taps **Add to Home Screen**.
2. The friend opens Roku Pack and taps **Sign in with Google**. Google asks for permission to "see and edit only the files this app creates."
3. On first sign-in, the app looks for a sheet named **Roku Pack Workout Log** that it created before. If none is found, it creates one with a `workouts` tab and the header row.
4. The **Log** screen has one big text box and a **Save** button. The friend types, or taps the keyboard mic and says, e.g. "bench 60 kilo 10 reps then 8".
5. On **Save**, the entry is first stored on the phone (the outbox), the text box clears, and "Saved" shows. Then the app sends it to the sheet as one new row.
6. If the phone is offline, the entry stays in the outbox with a "waiting to sync" label. It is sent when the app is open and online again.
7. If the Google sign-in has expired, the app asks Google for a new one during the Save tap. If that fails, the entry stays in the outbox and the app shows "Sign in again."
8. If the sheet was deleted, the entry stays in the outbox and the app asks "Sheet missing. Create a new one?" On yes, it creates a new sheet and sends the waiting entries.
9. If a send fails partway and is retried, the app checks the entry's `id` is not already in the sheet before adding it, so no entry is saved twice.
10. The **History** screen lists past entries, newest first: rows read from the sheet, plus outbox entries marked "waiting to sync."
11. Editing and deleting are not in the app. Users can fix rows directly in Google Sheets.

## Sheet format

Tab `workouts`, one row per entry:

| Column | Example | Notes |
|---|---|---|
| `id` | `3f2a…` | Random ID made on the phone. Stops double saves. |
| `date` | `2026-12-10` | The user's local date when saved. |
| `raw_text` | `bench 60 kilo 10 reps then 8` | Exactly what was typed or spoken. |
| `created_at` | `2026-12-10T19:42:05-05:00` | Local time with time zone. |

The later AI step will write structured data to a separate tab (one row per set, linked by `id`), because one entry can hold many exercises and sets. That tab is not part of version 1.

## Parts of the app

```
Phone browser (Roku Pack PWA)                    Google (per user)
┌──────────────────────────────────┐
│ Screens: Sign in, Log, History   │
│   │                              │
│ auth ── Google Identity Services ┼──► Google account (drive.file)
│   │                              │
│ outbox (on-phone queue) ─────────┼──► Drive API: find or create the sheet
│   │                              │
│ sheets client ───────────────────┼──► Sheets API: add row, read rows
└──────────────────────────────────┘
No server of ours. GitHub Pages only serves the app files.
```

| Part | Job | Uses |
|---|---|---|
| `auth` | Sign in, keep a valid access token, get a new one on a tap. | Google Identity Services |
| `sheets client` | Find or create the sheet, add a row, read rows, check if an `id` exists. | Drive API, Sheets API (plain `fetch`) |
| `outbox` | Store entries on the phone first; send them in order; keep them on failure. | AsyncStorage (browser storage on web; works on native later) |
| `screens` | Sign in, Log, History. | Expo Router |
| service worker | Lets the app open with no signal. | Added after `expo export` |

Only `auth` is web-specific. The native app later swaps it for native Google Sign-In.

## Risks

| Risk | Plan |
|---|---|
| Google sign-in inside a home-screen app on iPhone has been unreliable. | Build a one-page throwaway test first, on a real iPhone, before anything else. If it fails, rethink before building. |
| iPhone may clear web storage for apps not used for a while. | The outbox sends entries right away when online, so little sits on the phone for long. |
| While the Google app is in "testing" mode, sign-in may expire about every 7 days, and only listed test users can sign in. | Add friends as test users first. Check if publishing with only `drive.file` needs Google review. |
| "Roku" is also a TV brand. | Fine for a private app. Rename before any public store release. |

## Testing

- Automated tests (Jest) for `outbox` and `sheets client`, with Google responses faked: send in order, keep on failure, no double save on retry, create the sheet when missing.
- On real phones (iPhone Safari and Android Chrome, both from the home screen): save online; save in airplane mode, then go online; save after the sign-in expired; delete the sheet, then save.

## Not in version 1

Editing or deleting entries in the app, AI formatting, charts and stats, sharing between friends, native app builds, and any app store release.

## Version 1.1: voice-first Log and a workout form

A text box makes people feel they must type. Version 1.1 makes speaking the default, and adds a form for people who want exact sets.

### Use-case details

**Voice mode (default)**

1. Log opens with a **"Voice | Form"** switch at the top, set to the mode used last time (Voice the first time), and a **"日本語 | EN"** switch, set to the phone's language the first time (`ja-JP` if the browser language starts with `ja`, else `en-US`). Both choices are remembered on the phone.
2. If the browser has no speech recognition (`SpeechRecognition` / `webkitSpeechRecognition`), Voice shows the text box from version 1 instead, with a short note: "Voice input isn't available here."
3. The user presses and holds a big **mic** button ("Hold to talk") and speaks; it shows "Listening… release to stop". Letting go stops it, and sliding the finger off the button counts as letting go. Pauses while holding do not stop it; if the browser ends recognition while the button is still held, it restarts quietly. A quick tap (under about 300 ms) records nothing and shows "Hold to talk". On iPhone, holding does not select text or open the long-press menu.
4. What was said during one hold is added as one line in a list under the mic, including a final result that arrives just after letting go. Each hold adds another line. If nothing was recognised, no line is added and "Didn't catch that. Hold and speak." shows.
5. The user can tap a line to edit it, or remove it.
6. **Save** puts all lines into one note (one line each, joined with newlines) and saves it as today. The list then clears.
7. If recognition fails or mic permission is refused, a short message shows and the list is kept. The user can also type a line.

**Form mode**

8. One exercise card: a **name** box (free text) and a set list with **reps** and **kg** boxes.
9. **"+ Set"** adds a set with the previous set's reps and kg filled in. **"+ Exercise"** adds another card. Sets and cards can be removed.
10. **Save** needs at least one exercise with a name and one set with reps (a whole number from 1 to 1000). Empty kg = 0 (bodyweight); kg may have decimals, from 0 to 1000. A whole note over 5,000 characters is refused with "Too long to save. Please shorten it." and the draft is kept.
11. On Save, `workouts` gets one row with readable `raw_text` (e.g. `Bench press: 10×60kg, 8×60kg`, one exercise per line). A new `sets` tab gets one row per set. The form then clears.

**Both modes**

12. Saving, the outbox, offline, sync, no double saves and all error messages work as in version 1. Form entries wait in the outbox offline the same way.
13. New sheets are created with both tabs. For sheets made before version 1.1, the app adds the `sets` tab (with its header) the first time a form entry is sent.
14. History shows form entries as their readable text, like voice notes.

### `sets` tab format

Tab `sets`, one row per set, linked to `workouts` by `entry_id`:

| Column | Example | Notes |
|---|---|---|
| `entry_id` | `3f2a…` | The `id` of the entry's `workouts` row. |
| `exercise` | `Bench press` | As typed in the form. |
| `set` | `1` | Counts from 1 on each exercise card in the entry. Two cards with the same name each start at 1. |
| `reps` | `10` | Whole number from 1 to 1000. |
| `weight_kg` | `60` | Number from 0 to 1000; 0 means bodyweight. |

This is the tab the later AI step was meant to fill (see "Sheet format"). In version 1.1 only form entries write to it; voice notes still keep only their raw text.

### Saving a form entry safely

A form entry needs two appends (`sets`, then `workouts`) that Google does not make atomic. The `sets` rows go first and the `workouts` row last, so a `workouts` row means "this entry is fully saved". Before adding sets, the app skips them if that `entry_id` already has rows in `sets`. A retry after any failure therefore adds no sets twice and loses none.

### Risks (version 1.1)

| Risk | Plan |
|---|---|
| Speech recognition on iPhone may be missing or unreliable, especially in a home-screen app. | Check on a real iPhone. If it is missing, Voice falls back to the text box. |
| Chrome sends speech audio to Google's servers for recognition, so voice needs a signal. | Offline, recognition fails with a message; the user can type a line, and saving still works offline. |
| A form entry's two appends could half-finish. | `sets` first, `workouts` last, and skip sets already there (above). Covered by tests. |
| The `sets` tab is added to old sheets with a fixed internal tab id, so the tab and its header appear in one step. | If a user's own tab already uses that id (very unlikely), sending form entries fails with "Could not sync, will retry." |

### Not in version 1.1

Exercise suggestions, rest or time fields, editing saved entries, and AI formatting of voice notes.

## Order of work

1. Throwaway test: Google sign-in and adding one sheet row, from the home screen on a real iPhone.
2. Google Cloud setup: project, Drive and Sheets APIs, OAuth web client, test users.
3. Expo project with web output, and GitHub Pages deploy.
4. `sheets client` and `outbox`, with tests.
5. Screens: Sign in, Log, History.
6. Service worker for offline open.
7. Real-phone tests, then share the link with friends.

## Version 1.2: new look, last time's numbers, History by day

Version 1.1 works but looks plain, and the form does not help people remember what they lifted last time. Version 1.2 gives the app its own look (approved mockups: warm maple for light, dark gym for dark), shows last time's numbers in the form, and groups History by day with simple totals.

### Use-case details

**Look**

1. The app follows the phone's light/dark setting and switches live. Light = warm maple (off-white `#fbf7f2`, maple red `#d6342c`); dark = dark gym (`#121417`, lime `#c6f432`). Colours come from one theme file; no screen hard-codes colours.

**Navigation**

2. Log and History have bottom tabs **Log | History**, replacing the History link. Sign in has no tabs.

**Voice**

3. A big round mic in the middle labelled "Hold to talk", with the hint "Hold, speak one set, let go". The language switch sits top right. Lines show as cards with a ✕. "+ Type a line" stays. Save reads "Save (N lines)" and is disabled with no lines. Hold-to-talk behaviour does not change.

**Form: last time's numbers**

4. When an exercise name is filled in, the app finds the most recent saved form entry with the same name (trimmed, case-insensitive). It looks in the sheet's `sets` rows (joined to `workouts` for the date) and in entries still waiting in the outbox.
5. If found, the card shows "Last time, <date>: 60 kg × 10, 60 kg × 8" and a **Use** button. Tapping **Use** replaces this card's sets with last time's sets (reps and kg).
6. Each set row shows last time's set with the same number, in grey, in a "Last" column. It is empty if there is none.
7. If nothing is found, nothing is shown. If the sheet cannot be read (offline, signed out), it uses what was already loaded plus the outbox, and shows no error.
8. The app reads the sheet's `sets` and `workouts` rows when Log opens and after each successful sync, and keeps them in memory. No extra request per keystroke.

**History by day**

9. Entries are grouped by `date`, newest day first. The day header reads "Today · Thu Dec 11", "Yesterday · Wed Dec 10", or "Mon Dec 8" (English).
10. Each day shows stats from its form entries only: the number of distinct exercises, the number of sets, and total kg (sum of kg × reps), e.g. "2 exercises · 5 sets · 2,915 kg". Voice notes are not counted. A day with no form entries has no stats line.
11. Inside a day, entries are newest first. Entries still waiting show "· waiting to sync". Reading errors and sign-in messages stay as in version 1.1.

**Unchanged:** saving, the outbox, sync, offline, errors, demo mode (it supports everything above, including last time's numbers from the fake sheet), and the sheet format.

### Notes

- The mockups show last time's sets as kg×reps (`60×10`) and the form's columns as SET, LAST, KG, REPS; the app follows them. The readable `raw_text` saved to `workouts` keeps its version 1.1 form (`10×60kg`) so the sheet format does not change.
- Totals are a simple sum of kg × reps; bodyweight sets (0 kg) count their sets but add no kg.
- Last time's sets follow their stored `set` number, so rows sorted in the sheet still map set 1 to set 1. If two cards in one entry have the same name, their sets merge into one "last time", ordered by set number; sets with the same number keep the order they were saved in, and the Last column shows the first of them.
- Last time's sets read `60 kg × 10` (with the unit) so they cannot be confused with History's `10×60kg`.
- **Use** replaces the card's sets. If the card already had typed values, "Replaced · Undo" shows for a few seconds, and Undo puts the typed sets back.
- The sheet is read with unformatted values, so a locale or number format ("62,5", "62.50 kg") cannot drop or round a set.
- Colours reach WCAG AA: 4.5:1 for text, muted text and the accent on the background and on cards; 3:1 for last time's numbers and input borders. Tap targets are at least 44 px.

## Version 2.0: shared spreadsheet backend and a Friends feed

> **Data model replaced in version 3.0** (tabs, the note-per-save outbox, the Friends feed's cards). The backend, sign-in and security rules below still hold.

Friends want to see each other's workouts. With one sheet per user that is impossible without sharing Drive files. Version 2.0 keeps the data in **one spreadsheet in Yuta's Drive, used only as a database**, behind a **Google Apps Script web app** that checks who is calling. It replaces the per-user sheets, all Drive/Sheets calls from the browser, and the `drive.file` permission.

### Use-case details

**Setup (Yuta, once)**

1. A spreadsheet "Roku Pack DB" in Yuta's Drive with tabs `members` (`email`, `display_name`, `joined_at`, `google_sub`), `workouts` (`id`, `user_email`, `date`, `raw_text`, `created_at`, `user_sub`) and `sets` (`entry_id`, `exercise`, `set`, `reps`, `weight_kg`). The script creates missing tabs and headers, and saves the spreadsheet's id for requests (`setup`, run once from the editor: a web app cannot use its bound spreadsheet).
2. The script is pasted into Extensions > Apps Script and deployed as a web app: Execute as **Me**, Who has access **Anyone**. The script itself refuses every non-member.
3. A Google OAuth web client asking only for `openid email profile` (no Drive). Repo variables: `GOOGLE_CLIENT_ID` and `ROKU_API_URL` (the web app URL); the script also needs the client ID (Script Properties `GOOGLE_CLIENT_ID`).

**Using the app**

4. Sign in with Google (Google Identity Services ID token). The app sends the ID token with every request. A member opens Log. A non-member sees: "You're not on the Roku Pack friends list yet. Ask the group owner to add you."
5. Save works as before: stored on the phone first (outbox), then sent in order. The script takes the email **only from the verified token**, never from the request body; skips an `id` it already has from the same user (idempotent); refuses an `id` that belongs to someone else; writes `sets` rows before the `workouts` row; serialises writes (`LockService`).
6. History and "last time" read only the signed-in user's rows, through the script.
7. A third tab **Friends**: a feed of cards (approved style "A. Cards"), everyone's workouts newest first including the user's own ("You"). Each card: display name and initial avatar, time, stats (exercises · sets · kg) and sets, or the voice note text marked 🎙. Latest 50, "↻ Refresh", and "Load more" (cursor-based).
8. Offline: saving still works; the feed shows the last loaded copy with "Offline · showing saved feed".
9. Sign-in expiry: the app renews quietly if Google allows; otherwise "Sign in again" as before.
10. Removing someone from `members`: their next request is refused; their past workouts stay in the sheet but leave the feed (the feed shows only current members).
11. Every workout is shared to the feed (no per-post switch yet).

### Data model

One spreadsheet, "Roku Pack DB":

| Tab | One row per | Columns |
|---|---|---|
| `members` | Friend allowed in | `email` (Google account), `display_name` (shown in the feed), `joined_at`, `google_sub` (the Google account id, recorded on first sign-in) |
| `workouts` | Saved note (voice or form) | `id`, `user_email`, `date`, `raw_text`, `created_at`, `user_sub` (the Google account id, both from the verified token) |
| `sets` | Set from a form entry | `entry_id` (= `workouts.id`), `exercise`, `set`, `reps`, `weight_kg` |

Every text cell is written with a leading `'`, so Sheets stores it as text: nothing becomes a formula (`=`, `+`, `-`, `@`) or a date. Numbers (`set`, `reps`, `weight_kg`) are stored as numbers. Sets rows with no `workouts` row (a half-finished save) are ignored by every read.

### Script actions

All requests are `POST` with a `text/plain` JSON body `{ action, idToken, … }` (no CORS preflight). The script always answers JSON `{ ok: true, … }` or `{ ok: false, error: <code> }`; Apps Script cannot set HTTP status codes.

| Action | Returns |
|---|---|
| `whoami` | The caller's `display_name` |
| `save` | Stores one entry (`id`, `date`, `raw_text`, `created_at`, optional `sets`) for the caller |
| `history` | Only the caller's own `workouts` and their `sets` |
| `feed` | Up to 50 workouts of current members, newest first: `author` (display name), `isYou`, time, text, sets, and a `nextCursor`. Never emails. |

Error codes: `unauthenticated` (token missing, invalid or expired), `not_member`, `bad_request`, `conflict` (the `id` belongs to someone else), `unknown_action`, `not_configured`, `server_error`.

### Security rules (release gate, fail closed)

- The script verifies the Google ID token with Google (`https://oauth2.googleapis.com/tokeninfo`): `aud` must equal the client ID, `iss` must be Google, `exp` in the future, `email_verified` true. Any failure, or no client ID configured, refuses the request. No home-made passwords, secrets or session tokens.
- A successful check may be cached for up to 5 minutes (never past `exp`) under a SHA-256 hash of the token; the token itself is never stored or logged.
- Then the email must be in `members`. Unknown actions are refused.
- Reads return only what each action allows: own rows for `history`; current members only, by display name, for `feed`.
- Sizes and types are checked on the server too: note ≤ 5,000 characters, ≤ 50 exercises and ≤ 500 sets per entry, exercise name ≤ 100 characters, reps 1–1000 (whole), kg 0–1000, `id` ≤ 64 safe characters, `date` as `YYYY-MM-DD`.
- On the phone, the outbox, the saved feed and the sheet rows kept in memory are keyed by the signed-in Google account, so a second account on the same phone never sends or sees the first account's entries.
- Feed text from other members is shown only as plain text, never as HTML.

### After the review (fix round)

**Backend**

- Requests open the spreadsheet by the id `setup` saved (Script Property `DB_SPREADSHEET_ID`), never one from the caller. Missing → `not_configured`.
- **Orphan sets.** A save interrupted after its sets were written leaves sets with no `workouts` row. A later save of that id deletes them first and writes the caller's own sets, so nobody inherits them.
- Writes are flushed after the sets and after the `workouts` row, while the lock is held.
- Entry ids must be canonical UUIDs; all id- and email-keyed lookups use `Map`, so names like `constructor` mean nothing special.
- **Trust on first use.** A member's first successful sign-in records the token's `sub` in `google_sub`; afterwards the `sub` must match. Someone who later gets a recycled email address cannot use the row. The owner clears `google_sub` to let a friend move to another Google account.
- `created_at` must be between 2020-01-01 and a day after now. The feed cursor is written and read by one pair of functions.
- Before asking Google, the script reads the token's payload (no signature check) and refuses tokens for another client ID or already expired, so junk does not use up the tokeninfo quota. tokeninfo stays the real check.

**App**

- **One account per send.** Each drain of the outbox uses one account's token snapshot and stops as soon as another account signs in; only entries sent with that account leave its queue.
- **Late answers.** Each feed and History request remembers the account it was asked for; an answer for an account that is no longer signed in is dropped, and the saved feed is written only for the account asked for. The feed and its cursor reset when the account changes.
- **Not a member.** The app deletes that account's saved feed, forgets its History and last-time rows, and shows only the message with "Use another Google account" (which forgets the user and turns off Google's automatic sign-in). If the last answer was "not a member", the app opens at Sign in.
- **Refused for good.** The form checks the same limits as the backend before queueing (≤ 50 exercises, ≤ 500 sets, the value ranges). An entry the script still refuses for good (`bad_request`, `conflict`) leaves the queue for a "Couldn't save" list on Log, with Copy and Remove, so later entries are not blocked.
- `not_configured` (no web app URL, or the backend not set up) shows "The app is not set up yet."
- A quiet renewal gives up after about 5 s, so "Sign in again" appears quickly.

### After the second review

- **One session generation.** The app keeps one session: who is signed in, their token, and a generation that moves on with every sign-in, sign-out or account change (so A → B → A is noticed). Every request (send, History, last time, feed, membership check) captures `{account, token, generation}` before any await, picks the queue or saved data of that account, and checks the generation after every await before it writes state, removes from the queue, saves or shows anything. Screens listen to the session and clear private views at once when it changes.
- **Errors belong to their request.** A `not_member` or a refused token applies only to the account that made the request: only its data is deleted and marked, and a token is cleared only if it is still the active one.
- **One denial handler.** Any `not_member`, from any read or write (an empty-queue Log open included), clears that account's saved feed and rows, sets the mark and invalidates the session, so an older successful answer cannot fill the screens again. While marked, reads answer "not a member" without asking the script.
- **The mark can clear.** While marked, with a valid token, Sign in (and Friends ↻ Refresh) ask the script again quietly; a member now goes straight to Log. Google's button stays under the message, with "Signed in with the wrong account? Use another Google account".
- **Rows belong to a Google account.** `workouts.user_sub` (from the verified token) owns each row. History, last time, retries and conflicts compare it with the caller's account, and the feed shows a row only if its `user_sub` is a current member's `google_sub`. So a recycled email address never shows or claims the old holder's rows. The other side of this: a friend who moves to a new Google account (the owner clears their `google_sub`) no longer sees their earlier workouts, because those rows belong to the old `user_sub`; the owner can copy the new `google_sub` into those rows' `user_sub` to give them back.
- **Drafts belong to an account.** The unsaved Voice and Form drafts start empty when another account signs in, on sign-out, or after a denial, so one account's text can never be saved under another; a token renewal for the same account keeps them.
- **Denial and recheck are tied to their session.** A denial marks the account and invalidates the session at once, before any storage work; storage work for one account (saving its feed copy, denial cleanup, clearing the mark) runs one at a time. The quiet membership re-check keeps the session it started with, and Sign in acts only on a result for the current session. Only ↻ Refresh re-checks in Friends, so a denial asks the script at most once.

### Risks (version 2.0)

| Risk | Plan |
|---|---|
| The web app is reachable by anyone with its URL ("Anyone" access is needed for calls from the browser). | The script refuses every request without a valid Google ID token for our client ID and a `members` email. Before adding any data, Yuta deploys on the empty sheet and checks that an anonymous request is refused (README). |
| Yuta, as the owner of the spreadsheet, can read everyone's workouts. | Friends are told before they are added. |
| Apps Script is slow (about 1–3 s per call) and has daily quotas. | The outbox hides the delay; a few friends are far below the quotas. |
| Google sign-in tokens last about an hour, and quiet renewal may not always be allowed. | "Sign in again" stays as the fallback. |
| Data from version 1 (each user's own sheet) is not moved. | The app was not released to friends yet; old sheets stay in each user's Drive. |
| A removed member's past workouts stay in the sheet. | They leave the feed; Yuta can delete the rows by hand. |

### Not in version 2.0

Per-post privacy, likes or comments, editing or deleting saved entries, and moving version 1 data.

## Version 3.0: Workouts (Start/Finish), an exercise catalog, Activity

> **Replaces version 2.0's data model.** The v2 tabs (`workouts` as one note per row, `sets` keyed by `entry_id` with free-text exercise names) and the phone's per-note outbox are replaced. There is no real data yet, so nothing is migrated. v2's security rules all stay.

A note per Save made History and the feed a list of fragments. In version 3.0 one gym visit is one **Workout**, started and finished on purpose; exercises come from a shared catalog, so "last time" and stats no longer depend on spelling.

### Domain model

```
Category (system enum)   chest | back | legs | shoulders | arms | core | cardio | other
  └─ Exercise (added by users, shared with the whole group)
Member (our own user_id; google_sub only links the Google account)
  └─ Workout (one gym visit, Start → Finish) = one card in Activity and in History
       ├─ Sets        (exercise, position in the workout, reps, kg)
       └─ Voice notes (raw text; a later AI step turns them into sets — not now)
```

| Tab | Columns |
|---|---|
| `members` | `user_id`, `email`, `display_name`, `google_sub`, `joined_at` |
| `exercises` | `id`, `category`, `name`, `created_by` (user_id), `created_at` |
| `workouts` | `id`, `user_id`, `started_at`, `finished_at`, `date` |
| `sets` | `id`, `workout_id`, `exercise_id`, `position`, `reps`, `weight_kg` |
| `voice_notes` | `id`, `workout_id`, `text`, `created_at` |

- `user_id` is our own random id, made by the backend for a member row that has none (`setup`, or the first sign-in). The backend maps the token's `sub` → `members.google_sub` → `user_id`, and uses `user_id` everywhere else. `google_sub` is recorded on first sign-in and must match afterwards. To move a member to another Google account, the owner clears (or changes) `google_sub`; their history stays, because it belongs to `user_id`.
- `category` is a code enum: one list in the app (`src/categories.ts`, with the display names Chest, Back, Legs, Shoulders, Arms, Core, Cardio, Other) and one in the backend, kept identical by a test.
- `position` is the set's order in the whole workout (1..N). The per-exercise set number is derived from it, never stored. Voice notes are ordered by `created_at`.
- `started_at`, `finished_at` and `created_at` are local times with offset, as in v2; `date` is the local date at Start.

### Use-case details (approved)

**Workout**

1. When no workout is in progress, Log shows a big **Start workout**. Tapping it starts a Workout, stored on the phone (works offline).
2. During it, Log shows "Workout in progress · 42 min" and Voice | Form as now. Each Save adds to the current Workout (voice lines → one voice note; form → sets with positions). A "This workout" list shows what has been added; items can be removed. Nothing is posted yet.
3. **Finish** posts the whole Workout (start, end, sets, voice notes) through the outbox; it appears as one card in Activity and History. Finish needs at least one item. **Discard workout** asks to confirm.
4. If the app is closed mid-workout, it resumes on reopen. If it started more than 12 hours ago, Log asks "Finish or discard?".
5. Offline, Finish queues the Workout and sends it later (same outbox rules: idempotent by id, account-bound, generation checks, permanent rejections to "Couldn't save").

**Exercises**

6. The form picks an exercise by category, then from the group's exercises in it (searchable). No free-text exercise names any more.
7. **+ Add exercise** adds a name under the chosen category for everyone. A name that already exists in that category (ignoring case and spaces) reuses the existing exercise. Adding works offline: it is queued and sent before the Workout that uses it; the backend dedupes and returns the canonical id, and the Workout's sets are sent with it.
8. "Last time" works per exercise id.

**Voice**

9. Voice notes are stored as raw text inside the Workout and shown with 🎙. No parsing now.

**Screens**

10. The **Friends** tab is renamed **Activity**. One card per Workout: name + avatar, date, start time, duration, stats (exercises · sets · kg), sets grouped by exercise in workout order, voice notes.
11. **History**: the user's own Workouts, same cards, newest first.
12. **Top right**: the user's Google profile picture (from the ID token's `picture`; initial as fallback). Tapping opens a small menu: name and email, **Switch account**, **Sign out**. The demo label stays.

### Script actions

| Action | Body | Returns |
|---|---|---|
| `whoami` | — | `displayName` |
| `exercises` | — | Every exercise: `id`, `category`, `name` |
| `addExercise` | `exercise`: `id`, `category`, `name` | The canonical exercise: the existing one if the id is known, or if the category already has the name (ignoring case and spaces); otherwise the new one |
| `saveWorkout` | `workout`: `id`, `date`, `started_at`, `finished_at`, `sets` (`exercise_id`, `position`, `reps`, `weight_kg`), `voice_notes` (`text`, `created_at`) | `saved` (false for a retry of the caller's own id) |
| `history` | — | The caller's own Workouts as cards, newest first |
| `feed` | `cursor`, `limit` | Up to 50 cards of current members, newest first: `author` (display name), `isYou`, and a `nextCursor`. Never emails or user ids. |

A card is `id`, `date`, `started_at`, `finished_at`, `sets` (`exercise_id`, `exercise` name, `category`, `position`, `reps`, `weight_kg`, in position order) and `voice_notes` (`text`, `created_at`, in time order).

`saveWorkout` keeps v2's write rules under the lock: an id the caller already saved writes nothing; another member's id is `conflict`; sets and voice notes left by an interrupted save of that id are deleted first; `sets` and `voice_notes` rows are written and flushed before the `workouts` row, which means "fully saved". Set and voice-note row ids are made by the backend.

### Limits (checked in the app before queueing, and again in the backend)

| What | Limit |
|---|---|
| Workout length | Finish after Start, at most 12 h |
| Sets per workout | ≤ 100; positions exactly 1..N |
| Voice notes per workout | ≤ 20, each 1–2,000 characters |
| Items | At least one set or voice note |
| Reps / kg | Whole 1–1000 / 0–1000 |
| Exercise name | 1–60 characters (spaces trimmed and collapsed) |
| Exercises in the catalog | ≤ 1,000 |
| Times | Between 2020-01-01 and a day after now |
| Exercise in a set | Must exist in `exercises` |

### Decisions made while building (not in the brief)

- **Member lookup.** A row whose `google_sub` equals the token's `sub` is the member (so a Google address change does not lock them out). Otherwise a row with the token's email and an empty `google_sub` is claimed (trust on first use). Two rows with the same `google_sub` are refused (fail closed).
- **Offline exercises.** The phone gives a new exercise a random id at once. When the backend answers with a different canonical id (someone added the same name first), the phone remembers the pair and swaps the id in every queued Workout when it is sent, and in "last time".
- **"This workout" items.** One item per Save: a voice note, or the sets of one form Save. Removing an item removes all of it. Positions are given at Finish, in the order the sets were added.
- **A workout open more than 12 hours.** "Finish" there ends it at the time of its last item (so it stays within 12 h); "Discard" drops it.
- **Feed order.** Newest Start first.

### After the review (fix round v3.0)

- **Finish is safe across a crash.** Finish first marks the open Workout "finishing" with exactly what it sends, then queues it, then removes it. An open Workout found marked, or whose id is already queued or refused, is treated as finished (queued if needed; the script skips one already sent) and is never edited again.
- **Unsaved input at Finish.** If Voice lines or a Form card hold input not yet added, Finish asks "Add the unsaved items to this workout first?": Add and finish / Finish without them / Cancel.
- **"+ Add exercise" asks first.** It shows as a button only when nothing matches the search, otherwise as a small "Not listed?" link, and confirms "Add 'X' to Legs for everyone?", offering "Did you mean …?" for a close name (a start of it, or one or two letters off).
- **user_id must be unique.** A non-blank `user_id` must be a canonical id on one row only; any other row never lets anyone in and shows nothing in the feed, and `setup` lists them.
- **Exercise ids.** A known exercise id sent with another category or name is a `conflict`; the same name under a new id still reuses the existing exercise.
- **Full sheets grow.** Before an append, under the lock, a tab whose grid is full gets more rows.
- **Every send checks the session**, just before each call and before each outbox write.
- Log says "1 workout and 1 exercise waiting to sync"; the account menu closes on a tap outside it.
- **Button wording.** Voice and Form say **Add to workout** (not Save), since nothing is posted until Finish.
- **Avatars on cards.** The feed never carries pictures; cards show the initial avatar, except the user's own cards, which use their own Google picture.
- **Switch account vs Sign out.** Both forget the signed-in account on this phone and stop Google signing it in again by itself, then open Sign in; Switch account says "Pick the account to use". Unsent Workouts and an open Workout stay on the phone for that account. (In demo mode, Switch account signs in the other demo account.)

### Risks (version 3.0)

| Risk | Plan |
|---|---|
| Two friends add the same exercise offline under slightly different names ("Bench" / "Bench press"). | Dedupe only catches case and spacing. The owner can merge rows by hand later; no rename yet. |
| A Workout left open on the phone for days. | After 12 h, Log asks to Finish or Discard before anything else. |
| Every request reads whole tabs. | Fine for a few friends; see "For later" in `plan.md`. |

### Not in version 3.0

Turning voice notes into sets (AI), renaming or merging exercises in the app, editing a finished Workout, per-workout privacy.
