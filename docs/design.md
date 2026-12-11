# Roku Pack: Design (version 1)

| Status | Last updated |
|---|---|
| Draft, waiting for review | 2026-12-10 |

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

## Order of work

1. Throwaway test: Google sign-in and adding one sheet row, from the home screen on a real iPhone.
2. Google Cloud setup: project, Drive and Sheets APIs, OAuth web client, test users.
3. Expo project with web output, and GitHub Pages deploy.
4. `sheets client` and `outbox`, with tests.
5. Screens: Sign in, Log, History.
6. Service worker for offline open.
7. Real-phone tests, then share the link with friends.
