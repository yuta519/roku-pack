# Roku Pack Relay (Cloudflare Worker)

Shared Cloudflare Worker relay for Roku Pack (supporting upcoming MCP and Web Push integrations).

## Local Development

Create `worker/.dev.vars` (gitignored) for local secrets if needed:

```sh
ROKU_GAS_URL=https://script.google.com/macros/s/.../exec
RELAY_SHARED_SECRET=your-local-dev-secret
```

Run the local dev server:

```sh
npm --prefix worker run dev
```

Run typecheck and tests:

```sh
npm --prefix worker run typecheck
npm --prefix worker test
```

## Manual Deployment (`*.workers.dev`)

1. Authenticate Wrangler with your Cloudflare account:

   ```sh
   npx --prefix worker wrangler login
   ```

2. Set required Worker Secrets (never commit secrets to `wrangler.toml`):

   ```sh
   npx --prefix worker wrangler secret put ROKU_GAS_URL
   npx --prefix worker wrangler secret put RELAY_SHARED_SECRET
   ```

3. Deploy the Worker:

   ```sh
   npm --prefix worker run deploy
   ```

## GitHub Actions Auto-Deploy

Pushes to `main` touching `worker/**` (or `.github/workflows/deploy-worker.yml`), as well as manual `workflow_dispatch` runs, automatically run typecheck, tests, and `wrangler deploy` via [`.github/workflows/deploy-worker.yml`](../.github/workflows/deploy-worker.yml).

Configure the following GitHub Repository Secrets (**Settings → Secrets and variables → Actions**):

- `CLOUDFLARE_API_TOKEN` — Cloudflare API token created with the **Edit Cloudflare Workers** template.
- `CLOUDFLARE_ACCOUNT_ID` — Your Cloudflare Account ID.

## Endpoints

- `GET /health` — Returns `{ ok: true, service: "roku-pack-relay", configured: { gasUrl, relaySecret } }`.
- `POST /relay/ping` — Requires `Authorization: Bearer <RELAY_SHARED_SECRET>`. Returns `200 { ok: true, relay: "authenticated" }`, `401` if unauthorized, or `503` if `RELAY_SHARED_SECRET` is not configured.
- `POST /mcp` — Stateless Streamable HTTP MCP endpoint (JSON-RPC 2.0) supporting `initialize`, `notifications/*`, `ping`, `tools/list`, and `tools/call` (`whoami`, `list_exercises`, `get_history`, `get_feed`, `add_exercise`, `save_workout`).

## MCP Client Connection

Pass your Roku Pack `rp1.` session token directly as the Bearer token, or configure `MCP_AUTH_TOKEN` + `ROKU_SESSION_TOKEN` secrets on the Worker for single-user static token mapping:

```json
{
  "mcpServers": {
    "roku-pack": {
      "url": "https://<your-worker>.workers.dev/mcp",
      "headers": {
        "Authorization": "Bearer <your-rp1-session-or-mcp-token>"
      }
    }
  }
}
```
