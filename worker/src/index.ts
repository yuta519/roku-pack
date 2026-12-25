import { verifyRelaySecret } from './auth.js';
import type { Env } from './env.js';

function json(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === '/health') {
      if (request.method !== 'GET') {
        return json({ ok: false, error: 'method_not_allowed' }, 405, { Allow: 'GET' });
      }
      return json({
        ok: true,
        service: 'roku-pack-relay',
        configured: {
          gasUrl: Boolean(env.ROKU_GAS_URL),
          relaySecret: Boolean(env.RELAY_SHARED_SECRET),
        },
      });
    }

    if (pathname === '/relay/ping') {
      if (request.method !== 'POST') {
        return json({ ok: false, error: 'method_not_allowed' }, 405, { Allow: 'POST' });
      }
      const auth = await verifyRelaySecret(request, env.RELAY_SHARED_SECRET);
      if (auth === 'unconfigured') {
        return json({ ok: false, error: 'relay_unconfigured' }, 503);
      }
      if (auth === 'unauthorized') {
        return json({ ok: false, error: 'unauthorized' }, 401);
      }
      return json({ ok: true, relay: 'authenticated' });
    }

    return json({ ok: false, error: 'not_found' }, 404);
  },
};
