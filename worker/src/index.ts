import { resolveMcpToken, verifyRelaySecret } from './auth.js';
import type { Env } from './env.js';
import { handleMcpRequest } from './mcp/handler.js';
import { dispatchPushRequest, isVapidConfigured } from './push.js';

const MCP_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id',
  'Access-Control-Expose-Headers': 'MCP-Protocol-Version, WWW-Authenticate',
};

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

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store');
  for (const [key, value] of Object.entries(MCP_CORS_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, { status: response.status, headers });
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
          pushSecret: Boolean(env.PUSH_DISPATCH_SECRET),
          vapid: isVapidConfigured(env),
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

    if (pathname === '/mcp') {
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: {
            'Cache-Control': 'no-store',
            ...MCP_CORS_HEADERS,
          },
        });
      }
      if (request.method !== 'POST') {
        return json({ ok: false, error: 'method_not_allowed' }, 405, {
          Allow: 'POST, OPTIONS',
          ...MCP_CORS_HEADERS,
        });
      }
      const auth = resolveMcpToken(request, env);
      if (!auth.ok) {
        return json({ ok: false, error: auth.error }, auth.status, {
          ...MCP_CORS_HEADERS,
          ...(auth.status === 401 ? { 'WWW-Authenticate': 'Bearer realm="roku-pack-mcp"' } : {}),
        });
      }
      return withCors(await handleMcpRequest(request, env, auth.idToken));
    }

    if (pathname === '/push') {
      if (request.method !== 'POST') {
        return json({ ok: false, error: 'method_not_allowed' }, 405, { Allow: 'POST' });
      }
      return dispatchPushRequest(request, env);
    }

    return json({ ok: false, error: 'not_found' }, 404);
  },

  async scheduled(_controller: { cron?: string; scheduledTime?: number }, env: Env): Promise<void> {
    const gasUrl = env.ROKU_GAS_URL?.trim();
    const secret = env.PUSH_DISPATCH_SECRET?.trim();
    if (!gasUrl || !secret) return;
    await fetch(gasUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'dispatchPartnerNudges', secret }),
    });
  },
};
