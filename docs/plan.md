# Roku Pack v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A PWA where each user types or speaks a workout note, it is kept on the phone first, then added as one row to their own Google Sheet.

**Architecture:** Expo (TypeScript, Expo Router) exported for the web as one static page, hosted on GitHub Pages under `/roku-pack`. Four parts: `auth` (Google Identity Services token client, web only), `sheets client` (plain `fetch` to Drive and Sheets APIs), `outbox` (AsyncStorage queue sent in order), and three screens. A post-export script adds the manifest tags, a service worker and `404.html` to `dist/`.

**Tech Stack:** Expo SDK 58, Expo Router, React Native Web, AsyncStorage, Jest (`jest-expo`), GitHub Actions + GitHub Pages.

**Spec:** `docs/design.md`

## Global Constraints

- Google scope: `https://www.googleapis.com/auth/drive.file` only.
- OAuth client ID from `EXPO_PUBLIC_GOOGLE_CLIENT_ID`; never hard-coded. `.env.example` lists it.
- Sheet name `Roku Pack Workout Log`, tab `workouts`, header `id, date, raw_text, created_at`.
- `date` = local `YYYY-MM-DD`; `created_at` = local time with offset, e.g. `2026-12-10T19:42:05-05:00`.
- Base path `/roku-pack` (`experiments.baseUrl`).
- Project `.npmrc`: `registry=https://registry.npmjs.org/`.
- YAGNI: no editing, deleting, AI, charts, sharing, native builds.
- No real people's names in code or test data.
- This repo: do not commit, push, deploy, or touch Google Cloud. Each task ends with "leave uncommitted" instead of a commit step.

## File Structure

| File | Job |
|---|---|
| `package.json`, `app.json`, `tsconfig.json`, `.npmrc`, `.env.example`, `.gitignore` | Project setup |
| `src/entry.ts` | `Entry` type and `makeEntry` (id, local date, local time) |
| `src/sheets-client.ts` | Drive/Sheets calls and the error types |
| `src/outbox.ts` | On-phone queue; send in order; keep on failure; skip ids already in the sheet |
| `src/history.ts` | Merge outbox and sheet rows, newest first |
| `src/auth.ts` | Google Identity Services token client (web only) |
| `src/services.ts` | Wires the parts together; stores the sheet id; `syncOutbox` |
| `src/app/_layout.tsx`, `src/app/index.tsx`, `src/app/log.tsx`, `src/app/history.tsx` | Screens |
| `test/fake-google.ts` | In-memory fake of the Drive and Sheets endpoints used |
| `test/*.test.ts` | Jest tests |
| `public/manifest.json`, `public/icon.png` | PWA manifest and icon |
| `scripts/add-service-worker.mjs` | After `expo export`: add head tags, `sw.js`, `404.html` |
| `.github/workflows/deploy.yml` | Build and deploy to GitHub Pages |
| `README.md` | Run, client ID, deploy |

---

### Task 1: Project setup

**Files:** Create `package.json`, `app.json`, `tsconfig.json`, `.npmrc`, `.env.example`, `.gitignore`, `assets/*` (from `npx create-expo-app@latest --template blank-typescript --no-install`, in `/tmp`, then copied; drop `App.tsx` and `index.ts`).

- [ ] **Step 1:** Copy the scaffold into the repo. Add `.npmrc` with `registry=https://registry.npmjs.org/`.
- [ ] **Step 2:** Install:
  ```bash
  npm install
  npx expo install expo-router react-native-safe-area-context react-native-screens expo-linking expo-constants expo-status-bar react-native-web react-dom @react-native-async-storage/async-storage
  npx expo install --dev jest-expo jest @types/jest
  ```
- [ ] **Step 3:** `package.json`: `"main": "expo-router/entry"`, scripts `"test": "TZ=America/Toronto jest"`, `"export:web": "expo export --platform web && node scripts/add-service-worker.mjs"`, `"jest": { "preset": "jest-expo" }`.
- [ ] **Step 4:** `app.json`: name `Roku Pack`, slug `roku-pack`, `scheme: "rokupack"`, `plugins: ["expo-router"]`, `web: { output: "single", favicon }`, `experiments: { baseUrl: "/roku-pack" }`.
- [ ] **Step 5:** `.env.example`: `EXPO_PUBLIC_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com`. `.gitignore` adds `.env`.
- [ ] **Step 6:** Run `npx tsc --noEmit` once the first source file exists (Task 2). Leave uncommitted.

### Task 2: `entry`

**Files:** Create `src/entry.ts`; Test `test/entry.test.ts`.

**Produces:** `type Entry = { id: string; date: string; raw_text: string; created_at: string }`; `makeEntry(rawText: string, now?: Date, id?: string): Entry`.

- [ ] **Step 1: Failing test**
  ```ts
  import { makeEntry } from '../src/entry';

  test('uses the local date and local time with offset', () => {
    // Test run sets TZ=America/Toronto (UTC-5 in December).
    const entry = makeEntry('bench 60 kilo 10 reps then 8', new Date('2026-12-11T00:42:05Z'), 'id-1');
    expect(entry).toEqual({
      id: 'id-1',
      date: '2026-12-10',
      raw_text: 'bench 60 kilo 10 reps then 8',
      created_at: '2026-12-10T19:42:05-05:00',
    });
  });

  test('makes a new random id by default', () => {
    expect(makeEntry('a').id).not.toEqual(makeEntry('a').id);
  });
  ```
- [ ] **Step 2:** `npm test -- test/entry.test.ts` → FAIL (module not found).
- [ ] **Step 3: Implement**
  ```ts
  export type Entry = { id: string; date: string; raw_text: string; created_at: string };

  const pad = (n: number) => String(n).padStart(2, '0');

  export function makeEntry(rawText: string, now = new Date(), id = crypto.randomUUID()): Entry {
    const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const time = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    const offsetMinutes = -now.getTimezoneOffset();
    const sign = offsetMinutes >= 0 ? '+' : '-';
    const abs = Math.abs(offsetMinutes);
    const offset = `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
    return { id, date, raw_text: rawText, created_at: `${date}T${time}${offset}` };
  }
  ```
- [ ] **Step 4:** Test → PASS. Leave uncommitted.

### Task 3: `sheets client`

**Files:** Create `src/sheets-client.ts`, `test/fake-google.ts`; Test `test/sheets-client.test.ts`.

**Consumes:** `Entry`.
**Produces:**
```ts
export const SHEET_NAME = 'Roku Pack Workout Log';
export const TAB_NAME = 'workouts';
export class AuthError extends Error {}
export class SheetMissingError extends Error {}
export class GoogleApiError extends Error { status: number }
export type SheetsClient = {
  findOrCreateSheet(): Promise<string>;        // sheet id
  createSheet(): Promise<string>;
  assertSheetExists(sheetId: string): Promise<void>; // SheetMissingError if gone or in the trash
  readIds(sheetId: string): Promise<Set<string>>;
  readEntries(sheetId: string): Promise<Entry[]>;   // sheet order
  appendEntry(sheetId: string, entry: Entry): Promise<void>;
};
export function createSheetsClient(getToken: () => string | null, fetchFn?: typeof fetch): SheetsClient;
```

Google endpoints used:
- `GET https://www.googleapis.com/drive/v3/files?q=…&fields=files(id)` — find the sheet (`drive.file` only returns files this app made).
- `GET https://www.googleapis.com/drive/v3/files/{id}?fields=trashed` — deleted sheets go to the trash first and the Sheets API still accepts writes to them, so check this before sending.
- `POST https://sheets.googleapis.com/v4/spreadsheets` — create with tab `workouts` and the header row.
- `GET …/spreadsheets/{id}/values/workouts!A2:A` and `…!A2:D` — read ids / rows.
- `POST …/spreadsheets/{id}/values/workouts!A:D:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS` — `RAW` keeps text such as `=5x5` as typed.
- 401 → `AuthError`; 404 on a sheet call → `SheetMissingError`; other non-OK → `GoogleApiError`.

- [ ] **Step 1: Fake Google** (`test/fake-google.ts`): an in-memory store of sheets `{ id, name, trashed, rows: string[][] }` and a `fetch` that serves the endpoints above. Controls: `rejectTokens` (401 on every call), `appendsBeforeNetworkError` (after N appends, throw `TypeError` like an offline `fetch`), `loseNextAppendResponse` (store the row, then throw, as when the reply is lost), and `appendCount`. Full code in the file.
- [ ] **Step 2: Failing tests** (`test/sheets-client.test.ts`):
  - creates the sheet with tab `workouts` and the header when none exists; finds the same sheet next time.
  - ignores a sheet in the trash when finding.
  - `appendEntry` then `readEntries`/`readIds` return the entry; append uses `valueInputOption=RAW`.
  - no token → `AuthError` with no request; 401 → `AuthError`.
  - append to a deleted sheet → `SheetMissingError`; `assertSheetExists` on a trashed sheet → `SheetMissingError`.
- [ ] **Step 3:** Run → FAIL. **Step 4:** Implement `src/sheets-client.ts`. **Step 5:** Run → PASS. Leave uncommitted.

### Task 4: `outbox`

**Files:** Create `src/outbox.ts`; Test `test/outbox.test.ts`.

**Consumes:** `Entry`, `SheetsClient` (`assertSheetExists`, `readIds`, `appendEntry`).
**Produces:**
```ts
export type KeyValueStorage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };
export type Outbox = { add(entry: Entry): Promise<void>; list(): Promise<Entry[]>; send(sheetId: string): Promise<void> };
export function createOutbox(storage: KeyValueStorage, client: Pick<SheetsClient, 'assertSheetExists' | 'readIds' | 'appendEntry'>): Outbox;
```
Behaviour: `send` checks the sheet, reads its ids once, then for each entry in order: append unless its id is already there, then remove it from the outbox. It stops at the first error and rethrows; unsent entries stay. Entries added while sending are sent in the same run. A second `send` while one runs gets the same promise. Storage writes go through one lock so `add` and removal never overwrite each other.

- [ ] **Step 1: Failing tests** (`test/outbox.test.ts`), with an in-memory storage and the fake Google:
  - sends entries in order and empties the outbox.
  - keeps entries on failure (network error after the first append); a retry sends the rest in order.
  - no double save on retry: the first append is stored but its reply is lost; the retry adds no second row.
  - sheet missing: keeps entries and throws `SheetMissingError`; after `findOrCreateSheet` makes a new sheet, `send` to it adds them.
  - an entry added during a send is sent too; two `send` calls at once add each row once.
  - empty outbox makes no Google calls.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. Leave uncommitted.

### Task 5: `history`

**Files:** Create `src/history.ts`; Test `test/history.test.ts`.

**Produces:** `type HistoryItem = Entry & { waiting: boolean }`; `buildHistory(waiting: Entry[], sheetRows: Entry[]): HistoryItem[]` — outbox entries first (newest first, `waiting: true`), then sheet rows newest first; a row whose id is still in the outbox is shown once, as waiting.

- [ ] **Step 1:** Failing test for order and the duplicate rule. **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.

### Task 6: `auth` and wiring

**Files:** Create `src/auth.ts`, `src/connectivity.ts`, `src/services.ts`; Test `test/services.test.ts`.

**Produces:**
- `auth`: `loadGoogleIdentity(): Promise<void>`, `getAccessToken(): string | null` (sync; null within 60 s of expiry), `requestAccessToken(): Promise<string>` (call straight from a tap so the Google popup is allowed), `clearAccessToken()`. Token and expiry kept in memory and `localStorage`.
- `services`: `sheetsClient`, `outbox`, `getSheetId()`, `connectSheet()` (find or create, then store the id), `replaceMissingSheet()` (create, then store), and `syncOutbox(): Promise<'done' | 'offline' | 'needsSignIn' | 'sheetMissing' | 'failed'>`. `failed` means a send failed while online.
- `connectivity` (web only, swapped with `auth` for native): `isOnline()`, `onOnline(listener)`.

`auth` has no unit tests (browser-only GIS); it is checked by `tsc` and on real phones. `services` is tested with the fake Google and mocked `auth`/`connectivity`.

### Task 7: Screens

**Files:** Create `src/app/_layout.tsx`, `src/app/index.tsx`, `src/app/log.tsx`, `src/app/history.tsx`.

- `_layout`: Stack; loads Google Identity Services once.
- `index` (Sign in): if a sheet id is stored, go to Log. Otherwise a **Sign in with Google** button → `requestAccessToken` → `connectSheet` → Log.
- `log`: big multi-line text box, **Save**. On Save: if no valid token, ask Google first (in the tap); add to the outbox; clear the box; show "Saved"; then `syncOutbox`. Shows "N waiting to sync". `needsSignIn` → **Sign in again** button. `sheetMissing` → "Sheet missing. Create a new one?" + **Create new sheet**. Syncs on open and on the browser `online` event. Link to History.
- `history`: list from `buildHistory`, waiting items marked "waiting to sync"; if no token, a **Sign in again** button to load sheet rows.

- [ ] Run `npx tsc --noEmit` → no errors.

### Task 8: PWA and service worker

**Files:** Create `public/manifest.json`, `public/icon.png` (copy of `assets/icon.png`), `scripts/add-service-worker.mjs`.

Script (run after `expo export --platform web`): reads `experiments.baseUrl` from `app.json`; adds manifest, `apple-touch-icon` and `apple-mobile-web-app-*` tags and the service worker registration to `dist/index.html`; writes `dist/sw.js` that pre-caches every exported file under a cache named by a hash of the files, serves same-origin GETs cache first (navigations get the cached `index.html`), and deletes old caches; copies `index.html` to `404.html` so deep links work on GitHub Pages.

- [ ] Run `npm run export:web` → `dist/` has `index.html` (with the tags), `sw.js`, `404.html`, `manifest.json`.

### Task 9: Deploy workflow and README

**Files:** Create `.github/workflows/deploy.yml`, `README.md`.

- Workflow on push to `main` and manual run: checkout, Node 20, `npm ci`, `npm test`, `npm run export:web` with `EXPO_PUBLIC_GOOGLE_CLIENT_ID: ${{ vars.GOOGLE_CLIENT_ID }}`, `actions/upload-pages-artifact` (`dist`), `actions/deploy-pages`.
- README: run locally, set the client ID, deploy.

### Task 10: Final checks

- [ ] `npx tsc --noEmit`, `npm test`, `npx expo export --platform web` (via `npm run export:web`). Record real results. Leave everything uncommitted.

## Out of plan (Yuta's steps, from the design's order of work)

1. Throwaway iPhone home-screen sign-in test.
2. Google Cloud project, Drive + Sheets APIs, OAuth web client (origin `https://<user>.github.io`), test users.
3. Repo variable `GOOGLE_CLIENT_ID`, Pages source "GitHub Actions", push.
4. Real-phone tests.

## Fix round 1 (reviewers, 2026-12-10)

All 16 points applied; see the reply in the session. Main behaviour changes: Save is guarded against double taps and keeps text typed during a save; Google's script reloads when back online; sync also runs when the app becomes active; no Google popup when offline; History sorts by `created_at`; the service worker touches only `roku-pack-` caches; notes capped at 5,000 characters.

## Demo mode (2026-12-11)

`npm run web:demo` sets `EXPO_PUBLIC_DEMO_MODE=true`. Sign-in gives a fake token; `services.ts` uses a fake Google kept in browser storage (`src/demo/`), under separate `demo.` storage keys so demo notes never reach a real sheet. The Log screen gets a demo panel (Expire sign-in, Delete sheet, Fail next send). The export and the deploy workflow do not set the flag.

## Version 1.1 tasks (2026-12-11)

Spec: "Version 1.1" in `docs/design.md`.

- [x] **Sheet data:** `Entry` gets optional `sets` (`exercise, set, reps, weight_kg`). `sheets client` creates new sheets with `workouts` and `sets`; adds `ensureSetsTab` (adds the tab and header in one `batchUpdate` for old sheets), `readSetEntryIds` and `appendSets`. The fake Google supports several tabs. Tests first.
- [x] **Outbox:** for a form entry, append `sets` first (skipped if the `entry_id` is already in `sets`), `workouts` last. Tests: lost reply after the sets append; failure between the two appends; a retry after each adds no sets twice and loses none.
- [x] **Form logic** (`src/workout-form.ts`): empty card, "+ Set" copies the previous set, validation (reps whole > 0, kg ≥ 0 with decimals, empty kg = 0), readable `raw_text`, set rows numbered from 1 per exercise. Tests first.
- [x] **Speech** (`src/speech.ts`, web only): is it available, start/stop, one phrase per tap, error kinds; default language from the browser (`ja` → `ja-JP`, else `en-US`, tested).
- [x] **Log screen:** "Voice | Form" and "日本語 | EN" switches remembered on the phone; Voice: mic, editable line list, "+ Line", fallback text box; Form: cards, "+ Set", "+ Exercise", remove. Save, outbox and sync as before.
- [x] **Demo mode:** fake sheet with a `sets` tab; "Fail next send" still fails the next send.
- [x] **Checks:** `tsc`, `npm test`, `npm run export:web`, and both modes in `npm run web:demo` on a port other than 8081.

Done 2026-12-11. Checked: `tsc` clean, Jest 89/89, export passes with no demo code, both modes driven in a separate headless browser against `npm run web:demo` (speech faked; a real mic needs a real phone).

## Version 1.2 tasks (2026-12-12)

Spec: "Version 1.2" in `docs/design.md`; mockups approved by Yuta (warm maple light, dark gym dark).

- [x] **Theme:** `src/theme.ts` with the light and dark palettes, picked from the phone setting (`useColorScheme`, live). Styles built from the theme; a test fails if a screen or component file contains a colour literal.
- [x] **Navigation:** Log and History move into a tab group with bottom tabs **Log | History**; Sign in stays outside. Screens draw their own title row (title left, language switch and demo label right).
- [x] **Sheet reads:** `sheets client` gets `readSetRows` (the `sets` tab with numbers). Tests first.
- [x] **Last time:** `src/last-time.ts` finds the latest form entry per exercise name (trimmed, case-insensitive) from sheet rows joined to `workouts`, plus the outbox; formats "Dec 8" and `60×10, 60×8`. Form logic gets "Use" (copy last sets into the card). Tests first.
- [x] **Log:** loads `workouts` + `sets` rows on open and after each successful sync (kept in memory; read errors are silent). Voice: round mic, hint, line cards, "Save (N lines)". Form: "Last time … · Use" line, SET / LAST / KG / REPS rows.
- [x] **History by day:** `src/history.ts` groups by `date` with "Today · …", "Yesterday · …" or "Mon Dec 8" titles, per-day stats from form entries (exercises, sets, total kg), entries newest first. Tests first.
- [x] **Checks:** `tsc`, `npm test`, `npm run export:web`, and `npm run web:demo` in light and dark in a separate headless browser, with screenshots at `/tmp/roku-v12-*.png`.

Done 2026-12-12. Checked: `tsc` clean, Jest 180/180, export passes with no demo code; `npm run web:demo` driven in a separate headless browser in light and dark (speech faked), screenshots at `/tmp/roku-v12-*.png`, live light/dark switch without a reload.

## For later (noted 2026-12-12)

- Each Save (each successful sync) reads the whole `workouts` and `sets` tabs for last time's numbers. Fine for a few friends; once sheets get large, read only recent rows (e.g. the last N rows) instead.

## Version 2.0 tasks (2026-12-12)

Spec: "Version 2.0" in `docs/design.md`; architecture in `docs/architecture.md`.

- [x] **Backend core** (`backend/Code.js`, plain Apps Script, runs under Node for Jest): `handleRequest(body, deps)` with token verification (tokeninfo: aud, iss, exp, email_verified; cached ≤ 5 min by SHA-256 of the token), `members` check, actions `whoami`, `save` (lock, sets first, idempotent per user, `conflict` for another user's id, server-side limits, every text cell written as text), `history` (own rows), `feed` (current members, display names, newest first, cursor, 50 max); fixed error codes; `doPost` and `setup` wire the real `SpreadsheetApp`, `UrlFetchApp`, `LockService`, `CacheService`, `PropertiesService`. Tests first, both directions (members allowed; non-members, bad, expired, wrong-audience and unverified tokens refused).
- [x] **API client** (`src/api-client.ts`): `POST` with a `text/plain` JSON body, follows the redirect, maps error codes to error types (no message matching). Replaces `sheets-client`, Drive/Sheets calls and `drive.file`.
- [x] **Auth**: Google Identity Services ID token (Google's own button, quiet renewal with auto-select, "Sign in again" otherwise); token kept as before, never logged; the signed-in account (`sub`) keys the outbox, the saved feed and the in-memory rows.
- [x] **Outbox, Log, History, last time** on top of the API; non-member message.
- [x] **Friends tab** (`src/feed.ts` + screen): cards with initial avatar, time, stats, merged set lines or 🎙 voice note; "↻ Refresh", "Load more", offline copy with "Offline · showing saved feed".
- [x] **Demo mode**: the same `handleRequest` against a fake spreadsheet in browser storage, with fake members and posts; demo panel: Expire sign-in, Remove me from members, Fail next send.
- [x] **Deploy workflow**: `EXPO_PUBLIC_ROKU_API_URL` from the `ROKU_API_URL` repo variable.
- [x] **Checks**: `tsc`, `npm test`, `npm run export:web`, and `npm run web:demo` in light and dark in a separate headless browser on loopback, screenshots at `/tmp/roku-v2-*.png` (Friends included).

Done 2026-12-12. Checked: `tsc` clean, Jest 252/252 (backend rules both directions included), export passes with no Drive/Sheets calls; `npm run web:demo` on loopback in a separate headless browser, light and dark, screenshots at `/tmp/roku-v2-*.png`. Not yet done by the owner: the Apps Script deployment and the anonymous-denial check (README, "Backend setup").

## Fix round v2.0 (2026-12-12)

Done. Backend: the spreadsheet is opened by the id `setup` saves (a web app cannot use the bound spreadsheet); orphan sets from an interrupted save are replaced; writes are flushed under the lock; `Map` lookups and UUID ids; `google_sub` trust on first use; `created_at` range; a local payload check before tokeninfo. App: each send drain, feed and History request is bound to one account and its token; non-members keep nothing and can pick another account; permanently refused entries move to "Couldn't save"; "The app is not set up yet."; 5 s quiet renewal.

## For later (noted 2026-12-12, v2.0)

- Every request reads whole tabs (`members`, `workouts`, `sets`). Fine for a few friends; when the sheet grows, read pages or the last N rows instead (e.g. a `limit` on `history`, and the feed reading from the bottom).

## Version 3.0 tasks (2026-12-15)

Spec: "Version 3.0" in `docs/design.md`; architecture in `docs/architecture.md`. No migration: v2's tabs and phone data are replaced.

- [x] **Backend** (`backend/Code.js`): tabs `members` (with `user_id`), `exercises`, `workouts`, `sets`, `voice_notes`; `sub` → `google_sub` → `user_id` (made when missing, by `setup` or first sign-in); actions `whoami`, `exercises`, `addExercise` (dedupe by category and name ignoring case and spaces, canonical id back), `saveWorkout` (lock, orphans deleted, sets and voice notes before the workouts row, flushes, idempotent per member, `conflict`, limits), `history` and `feed` as Workout cards; `CATEGORIES` and `LIMITS` exported. Tests first, both directions.
- [x] **Shared lists**: `src/categories.ts` and `src/limits.ts`, with a test that they match the backend's.
- [x] **Open Workout** (`src/current-workout.ts`): Start, add a voice note or a form Save, remove an item, 12-hour check, Finish into a Workout with positions; stored per account.
- [x] **API client, outbox, services**: new actions; outbox items are new exercises and finished Workouts, sent in order with canonical exercise ids swapped in; catalog copy for offline; denial clears it too.
- [x] **Log**: Start workout, "Workout in progress · N min", Voice | Form adding to it, "This workout" with remove, Finish, Discard with confirm, resume, "Finish or discard?" after 12 h; the form picks category → exercise (search, + Add exercise); last time per exercise id.
- [x] **History and Activity** (Friends renamed): one card per Workout (`src/cards.ts`, `src/ui/WorkoutCard.tsx`).
- [x] **Account menu** (`src/ui/AccountMenu.tsx`): Google picture or initial, name and email, Switch account, Sign out.
- [x] **Demo mode**: fake members, exercises in a few categories, finished Workouts.
- [x] **Checks**: `tsc`, `npm test`, `npm run export:web`, headless demo in light and dark (Start → voice + form → Finish → Activity and History; add exercise offline; resume after reload; avatar menu), screenshots at `/tmp/roku-v3-*.png`.

Done 2026-12-15. Checked: `tsc` clean, Jest 345/345 (backend rules both directions, shared category and limit lists), export passes; `npm run web:demo` on loopback in a separate headless browser, light and dark: Start → voice note + form sets → Finish → Activity and History; + Add exercise offline, sent before the Workout; resume after reload; "Finish or discard?" after 12 h; account menu and Sign out. Screenshots at `/tmp/roku-v3-*.png`. Not yet done by the owner: the new Apps Script deployment (README, "Backend setup").

## Fix round v3.0 (2026-12-15)

Done. Backend: unique canonical `user_id`s (fail closed, `setup` lists problems), exercise id conflicts, full grids grow before appends. App: Finish marks before queueing and recovers on reopen; Finish asks about unsaved drafts; "+ Add exercise" confirms and suggests close names; the outbox re-checks the session before every call and write; waiting count by kind; account menu backdrop. README: moving and pausing a friend.
