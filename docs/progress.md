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
