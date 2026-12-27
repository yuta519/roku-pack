import { describe, expect, test, vi } from 'vitest';
import type { Env } from '../src/env.js';
import worker from '../src/index.js';
import { dispatchPushRequest, isValidHttpsEndpoint } from '../src/push.js';

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function generateTestVapidKeys() {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const jwkPriv = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return {
    publicKey: bytesToBase64Url(rawPub),
    privateKey: jwkPriv.d!,
    subject: 'mailto:test@example.com',
  };
}

describe('POST /push', () => {
  test('returns 405 on GET /push', async () => {
    const res = await worker.fetch(new Request('https://relay.example/push', { method: 'GET' }), {});
    expect(res.status).toBe(405);
  });

  test('returns 503 push_unconfigured when PUSH_DISPATCH_SECRET is missing', async () => {
    const res = await worker.fetch(
      new Request('https://relay.example/push', { method: 'POST', body: JSON.stringify({}) }),
      {},
    );
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: 'push_unconfigured' });
  });

  test('returns 401 unauthorized when bearer token does not match', async () => {
    const env: Env = { PUSH_DISPATCH_SECRET: 'expected-secret' };
    const res = await worker.fetch(
      new Request('https://relay.example/push', {
        method: 'POST',
        headers: { Authorization: 'Bearer wrong-secret' },
        body: JSON.stringify({}),
      }),
      env,
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: 'unauthorized' });
  });

  test('returns 503 vapid_unconfigured when VAPID secrets are missing', async () => {
    const env: Env = { PUSH_DISPATCH_SECRET: 'expected-secret' };
    const res = await worker.fetch(
      new Request('https://relay.example/push', {
        method: 'POST',
        headers: { Authorization: 'Bearer expected-secret', 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscriptions: [], payload: { title: 'Hi', body: 'Test' } }),
      }),
      env,
    );
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: 'vapid_unconfigured' });
  });

  test('isValidHttpsEndpoint accepts only clean HTTPS URLs', () => {
    expect(isValidHttpsEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isValidHttpsEndpoint('http://insecure.example/push')).toBe(false);
    expect(isValidHttpsEndpoint('https://bad url/push')).toBe(false);
    expect(isValidHttpsEndpoint('')).toBe(false);
  });

  test('dispatches with VAPID header and reports 410/404 as goneEndpoints', async () => {
    const keys = await generateTestVapidKeys();
    const env: Env = {
      PUSH_DISPATCH_SECRET: 'dispatch-secret',
      VAPID_PUBLIC_KEY: keys.publicKey,
      VAPID_PRIVATE_KEY: keys.privateKey,
      VAPID_SUBJECT: keys.subject,
    };

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/ok')) return new Response('', { status: 201 });
      if (url.includes('/gone')) return new Response('', { status: 410 });
      return new Response('', { status: 404 });
    });

    const req = new Request('https://relay.example/push', {
      method: 'POST',
      headers: { Authorization: 'Bearer dispatch-secret', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscriptions: [
          { endpoint: 'https://push.example/ok', p256dh: 'p1', auth: 'a1' },
          { endpoint: 'https://push.example/gone', p256dh: 'p2', auth: 'a2' },
          { endpoint: 'https://push.example/missing', p256dh: 'p3', auth: 'a3' },
        ],
        payload: { title: 'Roku Pack', body: 'Alice reacted 🔥', type: 'kudos', url: '/' },
      }),
    });

    const res = await dispatchPushRequest(req, env, mockFetch as unknown as typeof fetch);
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    expect(data.ok).toBe(true);
    expect(data.sent).toBe(1);
    expect(data.failed).toBe(2);
    expect(data.goneEndpoints).toEqual(['https://push.example/gone', 'https://push.example/missing']);
    expect(mockFetch).toHaveBeenCalledTimes(3);
    const firstInit = mockFetch.mock.calls[0][1] as RequestInit;
    const headers = firstInit.headers as Record<string, string>;
    expect(headers.Authorization).toMatch(/^vapid t=.+\..+\..+, k=/);
    expect(JSON.stringify(data)).not.toContain(keys.privateKey);
  });
});
