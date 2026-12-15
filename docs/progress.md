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

## 2026-12-12 — v1.2 review round 2, and the backend decision

- `db819f9`: 9 fixes. Unformatted reads, set-number order, read on open even when sync fails, real errors on the sets read, WCAG AA contrast with tests, 44 px targets, a Use button with Undo, "60 kg × 10", `persist-credentials: false`. Jest 206/206.
- Round 2: no Blocking points. `da9235d` ties Undo to a stable card id and raises placeholders to 3:1 (Jest 213/213).
- On hold, because the backend is changing: missing-`sets`-tab detection relies on Google's error wording (switch to a tab-title check), and History's last-good cache is not keyed by sheet id.
- Yuta: change the backend to one shared spreadsheet that acts only as a database, for a friends feed like Strava's. Chosen: an Apps Script backend in front of a spreadsheet in Yuta's Drive. Friends never see the sheet. Every workout is shared by default; a per-user share setting comes later. Feed scope (feed only, likes, comments) still open.

## 2026-12-12 — v2.0 decided: shared spreadsheet behind Apps Script, Friends feed

- Feed v1: feed only (likes and comments later), in the "Cards" style. Photos are wanted later.
- Membership: a `members` tab in Yuta's spreadsheet. Only listed Gmail addresses can sign in, post or read. Expanding beyond that is a joint decision with Yuta.
- Friends sign in for identity only (`openid email profile`; no Drive permission). The script verifies Google's ID token (aud, iss, exp, email_verified) and takes the email from the token, never from the request. Writes are idempotent by `id`, sets go before the workouts row, and formulas are blocked.
- Deploy order: deploy the script with the gate first, check that an anonymous request is refused, and only then add data.
- Built by `roku` from `/tmp/roku-v2-brief.md`.
- `3d44e87` docs and `a695aa2` feat: v2.0 built. Jest 252/252, 47 of them backend tests covering allowed and refused cases. Export has no Drive/Sheets calls. Demo checked headless in light and dark (`/tmp/roku-v2-*.png`).
- Security finding from `roku`: Expo's dev server listened on all interfaces by default, so earlier `npm run web` / `web:demo` runs (including the ones Yuta ran) were reachable from the same Wi-Fi. Fixed: `start`, `web` and `web:demo` now pass `--localhost`.
- Not run against real Google yet. Yuta's setup steps are in the README under "Backend setup".
- v2.0 review: Codex raised 3 Blocking points. (1) `getActiveSpreadsheet()` is not available in a web app; I confirmed this in Google's bound-script docs, and the Claude reviewer had wrongly called it fine. (2) An account switch during an outbox drain could post A's workout as B. (3) A late feed response could be cached under the wrong account. Also Important: a removed member still saw the saved feed, inherited-property ids, orphan sets reused by another caller, no flush before releasing the lock, recycled-email takeover, queue blocked by a permanently rejected entry, unbounded timestamps. The Claude reviewer added: no way to switch away from a wrong account, plus quota and README points.
- Sent all of them as `/tmp/roku-fix-v2.md` (16 points). Kept the ID token in localStorage, consistent with Yuta's decision to keep the shared origin and freeze the personal site.
- Fix round: `906037c` backend, `b3c471e` app, `1e77307` docs. All 16 points fixed. Jest 291/291 (72 backend). Demo checked headless. Round 2 review sent.
- v2.0 round 2: Codex found 2 Blocking account-switch races (before the drain's first await, and screens publishing after a late await) and 3 Important (errors applied to the wrong account, denial not central, ownership keyed by email so a re-enrolled recycled email sees old rows). The Claude reviewer found the not-member mark never clears and corrected its own round-1 claim about `getActiveSpreadsheet()`. Sent `/tmp/roku-fix-v2r2.md`: a central session generation, error context, a central denial handler, a clearable mark, `user_sub` ownership.
- Round-2 fixes: `4bae662` backend (`user_sub` ownership), `7dd1c45` app (session generation, central denial, clearable mark), `65a27d8` docs. Jest 304/304 (78 backend). Round 3 review sent.
- Round 3: the Claude reviewer found no Blocking or Important points. Codex found 1 Blocking (an unsaved draft survived an account switch, so a Save posted it under the other account) and 2 Important (denial ordering; the membership recheck's final guard). Fixed in `ddc5a2b` together with 2 Nits, without a 4th round. I checked the diff: drafts are keyed by the session's `sub` via `draft-owner`. `tsc` clean, Jest 313/313.
- v2.0 code is complete. Not run against real Google or Apps Script yet. Next: Yuta's setup (README "Backend setup"), then push.

## 2026-12-13 — Pushed v1.2 + v2.0; Pages deploy failing
- Yuta approved the push. Scanned for secrets first (none), then pushed `2f72290`. Build passes; `deploy-pages` fails with "Deployment failed, try again later." after creating the deployment (two runs).
- Rolled the Pages actions back to the last working versions (`aa6715b`: upload-pages-artifact v3.0.1, deploy-pages v4.0.5). It fails the same way, so the new action versions are not the cause.
- The export's file list matches the last good deploy (`ed0963f`) except two new JS chunks. GitHub status shows Pages operational. The live site still serves `ed0963f`. Most likely a GitHub-side or repo Pages setting issue; next: Yuta checks Settings > Pages and re-runs later.
- Re-run of `aa6715b` succeeded after a long `syncing_files` phase. The live site now serves v2.0 (new entry bundle), confirming a temporary GitHub Pages problem. Pages actions are still rolled back to v3/v4; retry v5 later.

## 2026-12-15 — v3.0 decided: Workouts, exercise catalog, Activity

- Yuta's points:
  - Google avatar top right;
  - one post per workout, not per voice input;
  - History grouped like posts;
  - rename Friends;
  - voice parsed by backend AI later;
  - system categories with user-added exercises.
- Decided:
  - a Workout with Start and Finish;
  - exercises shared with the whole group, with no seed list and names deduped per category;
  - fixed categories as a code enum (chest, back, legs, shoulders, arms, core, cardio, other);
  - our own `user_id` in `members`, with `google_sub` only as the Google link, so switching accounts keeps history;
  - `sets.position` gives the order in the workout (set numbers are derived from it);
  - "Activity" as the tab name.
- Tabs: members, exercises, workouts, sets, voice_notes. Brief: `/tmp/roku-v3-brief.md`. Before the build I compacted `roku`'s context.
- Built: `b6f1532` docs, `f46315a` backend, `54d8404` app, `7c4e45f` docs. Jest 345/345. Demo checked headless (`/tmp/roku-v3-*.png`). Review round 1 sent.
- Review round 1: Codex raised 1 Blocking (Finish is two local writes, so a crash between them allows editing a queued Workout and losing items) and 4 Important (duplicate user_ids authorise access, sheet grid not expanded before an append, no session recheck after the alias read, exercise id collision acknowledged as success). The Claude reviewer raised 2 Important (Finish drops unsaved drafts; '+ Add exercise' from half-typed search pollutes the shared catalog) and README/UX Nits. Sent `/tmp/roku-fix-v3.md`.
- Fix round: 6 commits up to `e01cc45`. Jest 368/368. Also fixed a bug found in passing: a member row with no email was still matched by `google_sub`, so clearing the email did not pause anyone. Round 2 review sent.
- Round 2: Codex raised 1 Blocking (a rejected exercise's dependent Workout would be saved under the wrong exercise) and 2 Important (Finish during speech finalisation; Finish disabled when only a draft exists). The Claude reviewer found nothing Blocking or Important, 2 Nits. Sent round-2 fixes.
- Round-2 fixes: `de3dc43`, `d9f09fc`. Jest 375/375. Round 3 (final) review sent.
- Round 3 (final): no Blocking points. Both reviewers found the same timing bug: draft handles read the last render, so "Add and finish" asked again, and a just-recognised phrase could be dropped. Fixed in `3138247` without a 4th round. Each editor now keeps its draft in a live snapshot, the mic adds the line before it stops listening, and the Finish sequence is the pure `runFinish`. I checked the diff: `tsc` clean, Jest 380/380. In the demo, Add and finish completed in one tap.
- v3.0 code is complete. Not run against real Google or Apps Script yet.
