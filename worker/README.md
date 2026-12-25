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

## Endpoints

- `GET /health` — Returns `{ ok: true, service: "roku-pack-relay", configured: { gasUrl, relaySecret } }`.
- `POST /relay/ping` — Requires `Authorization: Bearer <RELAY_SHARED_SECRET>`. Returns `200 { ok: true, relay: "authenticated" }`, `401` if unauthorized, or `503` if `RELAY_SHARED_SECRET` is not configured.
