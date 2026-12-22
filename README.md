# Roku Pack

Record a gym workout (Start → voice notes and sets → Finish) and see your friends' workouts. Workouts are kept on the phone first, then synced to a small Google Apps Script web app that stores everyone's workouts in one spreadsheet (**Roku Pack DB**) in the owner's Drive. The spreadsheet owner can read everyone's workouts.

Docs: [design](docs/design.md) · [architecture](docs/architecture.md) · [setup & operations](docs/setup.md)

## Quick start (demo mode)

Node 24, via Nix/direnv or nvm. Demo mode needs no Google setup: it runs against a fake backend in the browser, with fake friends.

```bash
git clone <repo-url> roku-pack && cd roku-pack
direnv allow        # Nix dev shell; or `nix develop`, or `nvm use`
cd frontend && npm ci
npm run web:demo    # then tap "Sign in (demo)"
```

## Run with the real backend

```bash
cd frontend
cp .env.example .env   # fill in the two values below
npm run web            # http://localhost:8081/
```

| Value | Local (`frontend/.env`) | Deploy (repository variable) |
|---|---|---|
| OAuth client ID | `EXPO_PUBLIC_GOOGLE_CLIENT_ID` | `GOOGLE_CLIENT_ID` |
| Web app URL | `EXPO_PUBLIC_ROKU_API_URL` | `ROKU_API_URL` |

Neither value is a secret; the Apps Script checks (valid Google sign-in + email in `members`) are what keep data private. Backend setup, member management, and deploy steps are in [docs/setup.md](docs/setup.md).

The dev server listens on `127.0.0.1` only. To try it from a phone on the same Wi-Fi, run `npx expo start --web --lan` on purpose and stop it when done. Google sign-in only works on origins listed in the OAuth client, so local use needs the separate local OAuth client and test backend (see setup doc) or demo mode.

## Test

```bash
cd frontend && npm test && npx tsc --noEmit
cd backend && npm test
```

## Deploy

Pushing to `main` tests, builds the web export, and deploys to GitHub Pages at `https://<github-user>.github.io/roku-pack/`. The repository must be named `roku-pack` (the Pages URL and app base path use `/roku-pack`). One-time Pages and variable setup: [docs/setup.md](docs/setup.md#deploy).

On iPhone, Google may ask you to sign in again about once an hour.
