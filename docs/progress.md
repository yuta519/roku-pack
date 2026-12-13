# Roku Pack: Progress

## 2026-12-10 — Design approved, build started

- Yuta approved `docs/design.md`: PWA on Expo (web), each user's own Google Sheet with `drive.file`, GitHub Pages hosting, free-text entries (keyboard mic for voice).
- Why PWA first: $0 on iPhone and Android; native iOS sharing needs the $99/yr Apple account.
- Yuta's go-ahead: MVP, build the whole app without asking for approvals. Review loop may move on after 3 rounds with no Blocking points.
- herdr agents: `roku` (Claude) builds; `rp-review` (Codex) and `rp-review2` (Claude) review; `line` (Claude) owns `smartphone-automation`, idle.
- Still Yuta's steps: Google Cloud OAuth client and test users, enabling GitHub Pages, testing sign-in from the iPhone home screen.

## 2026-12-10 — First build and review round 1

- `roku` built the whole app: `tsc` clean, Jest 17/17, web export OK, service worker adds 31 files. Real Google sign-in not tried (no client ID yet).
- Review round 1: Codex raised 3 Blocking and 7 Important points; the Claude reviewer raised 3 Important points and 8 Nits.
- Kept 16 fixes: double Save, Google script reload after an offline start, sync on resume, web-only code kept in one module, offline Save popup, single "Create new sheet", deep link with no sheet, service worker touching other sites' caches, long-note cap, visible sync errors, workflow permissions and Node 22, History sorting, `services` tests, cleanup, PWA icons, README.
- Dropped as overkill for this MVP: binding the queue to one Google account, cross-tab locks, 429 backoff. Reason: a home-screen app runs as one instance, and the account mix-up keeps the data in the same person's Drive.

## 2026-12-10 — Review round 2

- Fix round 1 applied: Jest 31/31, `tsc` clean, export OK (33 cached files).
- Round 2: no Blocking points. Both reviewers confirmed the round-1 fixes; the `packageManager` removal had not stuck.
- Sent 7 fixes: a second Sign-in tap could cancel the sign-in, two first-time sign-ins could make two sheets, keep `raw_text` exactly as typed, `packageManager` removal, History with no sheet, clear message when the client ID is missing, README preview using `mktemp -d`.

## 2026-12-10 — Review round 3: clean

- Fix round 2 applied: Jest 36/36 (new `auth` tests with a fake Google script), `tsc` clean, export OK.
- Round 3: neither reviewer raised a Blocking or Important point. Loop ended under Yuta's rule (3 rounds).
- Last Nits sent without a re-review: `packageManager: yarn` keeps coming back (probably corepack with `~/.yarnrc.yml`), so pin it to npm; show the missing-client-ID message on Save too; note that a popup Google never reports on blocks sign-in until a restart, to check on real phones.

## 2026-12-10 — Version 1 code complete

- Last Nits fixed: `packageManager` pinned to `npm@10.8.2` (yarn now refuses to run here), Save shows the missing-client-ID message, comment on the unreported-popup case.
- Checked by me: `tsc` clean, Jest 36/36. `roku` reports the web export is OK.
- Not done: commit (still uncommitted), crit review, real Google sign-in, deploy. Review snapshot: `/tmp/review-roku-pack-v1.md`.

## 2026-12-11 — Node 24 and quiet startup error

- Yuta's `npm run web` crashed on Node 20 (`Promise.withResolvers`; Expo needs >=22.13). Added `.nvmrc` (24) and `engines.node >=22.13`; CI reads `.nvmrc`; `packageManager` is `npm@11.11.0`.
- `_layout` now ignores a failed Google load at startup, so a missing client ID no longer shows the red dev error; the Sign in button still shows the message.
- Mistake: while testing, `roku` stopped Yuta's dev server on 8081. It now stops only processes it started.
- Checked: `tsc` clean, Jest 36/36 under Node 24. Still uncommitted.

## 2026-12-11 — Demo mode, commits

- Yuta wanted to try the app without Google sign-in. Added demo mode (`npm run web:demo`): fake sign-in, a fake sheet in browser storage, a panel with Expire sign-in / Delete sheet / Fail next send.
- Yuta authorised commits. `7763e3c` feat: Roku Pack v1 web app with demo mode (the whole app).
- Demo review: Codex found 1 Blocking (a demo note lost when storage is full) and 2 Important (the flag could switch on in a real export; "Fail next send" used up by History). Fixed in `9b7b3ca` fix: Harden demo mode, with 4 Nits. Jest 49/49; an export with the flag set produces the same files as a normal export.
- `roku` asked to run `rm -rf` on a command substitution; I declined it and had it delete its temp folder by the literal path.
- Demo re-review: no Blocking points. Codex rated the key rename (old demo data no longer read) Important. Dropped: demo data only, so migration code is overkill. If it shows up, clear site data for `localhost:8081`. The uncaught "Delete sheet" error when storage is full was also skipped (demo-only Nit).

## 2026-12-11 — v1.1 decided: voice-first Log and a workout form

- Yuta: a text box makes people feel they must type. Decided:
  - a big mic button using the browser's speech recognition, with the text box as fallback;
  - a list of spoken lines, saved as one note;
  - a "日本語 | EN" switch that follows the phone's language at first;
  - a "Voice | Form" switch, with the last mode remembered;
  - a form with free-text exercise names and sets of reps + kg;
  - form saves also write a new `sets` tab (`entry_id, exercise, set, reps, weight_kg`).
- My constraint for the build: append `sets` rows first and the `workouts` row last, and skip sets already in the tab, so a retry never loses or doubles them.
- Still open: mic support inside an iPhone home-screen app. It needs HTTPS, so it waits for GitHub Pages or a tunnel.

## 2026-12-11 — v1.1 built and review round 1

- `6c2ac4b` docs and `a953cf0` feat: Voice | Form Log. Jest 89/89. Checked in a headless browser with fake speech.
- Review: Codex raised 2 Blocking (a speech result during Save saved lines twice; old demo data crashed the demo) and 4 Important (mode switch drops drafts, no total length cap, a blank `sets` tab made by hand, huge numbers). The Claude reviewer raised 1 Important (mode switch).
- Fixed in `03014cc`: 8 points. Jest 106/106. Skipped: a hand-made or renamed `sets` tab, and two phones adding the tab at once.
- Yuta: keep `12×0kg` for bodyweight for now. Offline voice-to-text is not possible without a server, so we keep the "needs a signal" message.
- Review round 2 of v1.1: no Blocking points. Last edge cases fixed in `e31a1f8`: trimmed-line comparison after Save, demo reset also clears the demo sheet id, form errors name the exercise and set. Checked by me: `tsc` clean, Jest 111/111.

## 2026-12-11 — Hold to talk

- Yuta: record only while the mic button is held; release stops it. Built in `72ee36a` (Jest 122/122).
- Review: the main finding from both reviewers was that a missed release (Alt-Tab, a call, a second mouse button) left the mic on. That breaks Yuta's rule. Also: a second finger ended the hold, the restart loop had no limit, an error dropped words already heard, Android may repeat words in continuous mode, and Japanese rounds were joined with spaces.
- Not changed: recognition starts on press, and a quick tap is thrown away after it. Starting late would cut off the first word. Codex called this Blocking; I disagree, since the audio is still taken only while the button is held.
- Rounds 2 and 3: no Blocking points on phones. Fixed: a mouse chord kept the mic on (`33f5b19`); the repeat filter is Android-only, so real repeats are kept elsewhere; a quick tap plus an early error now discards; a 2 s safety timer. Last fix in `1c86aee`: Android drops only a true repeated start, so "squat 100" then "10" keeps both; the timer aborts the recognizer. I checked the diff: `tsc` clean, Jest 162/162.
- Accepted limits (Android only): a phrase really said twice in one hold is dropped. In Japanese there are no word boundaries, so a short phrase that matches the start of the earlier text (e.g. "100" then "10") is also dropped. Workaround: let go between sets.

## 2026-12-12 — Pushed and deployed to GitHub Pages

- Before the push I scanned history for secrets and open binds: only the placeholder client ID in `.env.example`. Pushed `main` (`ed0963f`) over SSH.
- Yuta made the repo public (free Pages) and set the Pages source to GitHub Actions. The re-run deploy succeeded.
- Checked anonymously: `/roku-pack/`, `sw.js`, `manifest.json` and icons return 200. `/roku-pack/log` returns GitHub's 404 status but serves the app (`404.html`), as designed.
- Not set yet: the `GOOGLE_CLIENT_ID` repo variable, so sign-in shows "not set up".

## 2026-12-12 — v1.2 redesign built

- Yuta looked at Hevy's App Store screenshots for ideas and chose redesign "B": a new look, last time's numbers in Form, and History grouped by day. Theme follows the phone: warm maple in light mode, dark gym in dark mode. Layout approved from mockups.
- `c207b63` docs, `29f4f51` feat (Jest 180/180; a test forbids colours outside `src/theme.ts`), `50b2e12` CI. GitHub had warned that Node 20 actions are deprecated; all four actions are now pinned to commit SHAs (checkout v7.0.1, setup-node v7.2.0, upload-pages-artifact v5.0.0, deploy-pages v5.0.1), all on Node 24.
- Screenshots in `/tmp/roku-v12-*.png`. Review in progress.

## 2026-12-12 — Security assessment before the Google client ID

- Both reviewers assessed the live app. Nothing is open to attack today.
- Main risk (Medium): Roku Pack shares the origin `https://yuta519.github.io` with the owner's personal site, so a script on that site could read the stored token and outbox, or ask Google for tokens as "Roku Pack". Yuta chose to keep it here and freeze the personal site (no new scripts, no unreviewed rebuilds, no other Pages projects on this origin).
- Low: use a separate OAuth client for `localhost`; no CSP or frame protection on Pages; the deploy supply chain (actions now pinned, `persist-credentials: false` coming); tell users voice goes to Google or Apple; the owner's details are in the public history.
- Fine: `drive.file` scope only, no XSS sink, `RAW` writes, the service worker never caches tokens or data, demo mode is off in production, no secrets in the repo.
