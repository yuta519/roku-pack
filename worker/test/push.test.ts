import { describe, expect, test, vi } from 'vitest';
import type { Env } from '../src/env.js';
import worker from '../src/index.js';
import { dispatchPushRequest, encryptWebPushPayload, isExpoPushToken, isValidHttpsEndpoint } from '../src/push.js';

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function generateTestVapidKeys() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const jwkPriv = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return {
    publicKey: bytesToBase64Url(rawPub),
    privateKey: jwkPriv.d!,
    subject: 'mailto:test@example.com',
  };
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array<ArrayBuffer> {
  let total = 0;
  for (const arr of arrays) total += arr.byteLength;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.byteLength;
  }
  return out;
}

async function hmacSha256(
  keyBytes: Uint8Array<ArrayBuffer>,
  data: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, data));
}

async function generateTestSubscription() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const authBytes = crypto.getRandomValues(new Uint8Array(16));
  return {
    keyPair: pair,
    uaPublic: rawPub,
    authBytes,
    p256dh: bytesToBase64Url(rawPub),
    auth: bytesToBase64Url(authBytes),
  };
}

async function decryptWebPushPayload(
  body: Uint8Array<ArrayBuffer>,
  subscriberPrivateKey: CryptoKey,
  uaPublic: Uint8Array<ArrayBuffer>,
  authSecret: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const enc = new TextEncoder();
  const salt = body.slice(0, 16);
  const rs = new DataView(body.buffer, body.byteOffset, body.byteLength).getUint32(16, false);
  const idlen = body[20];
  expect(rs).toBe(4096);
  expect(idlen).toBe(65);
  const asPublic = body.slice(21, 21 + idlen);
  const ciphertext = body.slice(21 + idlen);

  const asPublicKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: asPublicKey }, subscriberPrivateKey, 256),
  );
  const prkKey = await hmacSha256(authSecret, ecdhSecret);
  const keyInfo = concatBytes(enc.encode('WebPush: info\0'), uaPublic, asPublic);
  const ikm = (await hmacSha256(prkKey, concatBytes(keyInfo, new Uint8Array([0x01])))).slice(0, 32);
  const prk = await hmacSha256(salt, ikm);
  const cek = (
    await hmacSha256(prk, concatBytes(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([0x01])))
  ).slice(0, 16);
  const nonce = (
    await hmacSha256(prk, concatBytes(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([0x01])))
  ).slice(0, 12);

  const cekKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['decrypt']);
  const padded = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, cekKey, ciphertext));
  expect(padded[padded.byteLength - 1]).toBe(0x02);
  return padded.slice(0, padded.byteLength - 1);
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

  test('encrypts Web Push payload with RFC 8291 aes128gcm (round-trip)', async () => {
    const sub = await generateTestSubscription();
    const original = JSON.stringify({
      title: 'Roku Pack',
      body: 'Alice reacted 🔥',
      type: 'kudos',
      url: '/timeline',
    });
    const plaintext = new TextEncoder().encode(original);
    const encrypted = await encryptWebPushPayload(plaintext, sub.p256dh, sub.auth);

    expect(encrypted.byteLength).toBeGreaterThan(86 + plaintext.byteLength);
    expect(new DataView(encrypted.buffer, encrypted.byteOffset, encrypted.byteLength).getUint32(16, false)).toBe(4096);
    expect(encrypted[20]).toBe(65);
    expect(encrypted[21]).toBe(0x04);

    const decrypted = await decryptWebPushPayload(encrypted, sub.keyPair.privateKey, sub.uaPublic, sub.authBytes);
    expect(decrypted).toEqual(plaintext);
    expect(new TextDecoder().decode(decrypted)).toBe(original);
  });

  test('dispatches with VAPID header and reports 410/404 as goneEndpoints', async () => {
    const keys = await generateTestVapidKeys();
    const sub1 = await generateTestSubscription();
    const sub2 = await generateTestSubscription();
    const sub3 = await generateTestSubscription();
    const env: Env = {
      PUSH_DISPATCH_SECRET: 'dispatch-secret',
      VAPID_PUBLIC_KEY: keys.publicKey,
      VAPID_PRIVATE_KEY: keys.privateKey,
      VAPID_SUBJECT: keys.subject,
    };

    const mockFetch = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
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
          { endpoint: 'https://push.example/ok', p256dh: sub1.p256dh, auth: sub1.auth },
          { endpoint: 'https://push.example/gone', p256dh: sub2.p256dh, auth: sub2.auth },
          { endpoint: 'https://push.example/missing', p256dh: sub3.p256dh, auth: sub3.auth },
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
    expect(headers['Content-Encoding']).toBe('aes128gcm');
    expect(headers['Content-Type']).toBe('application/octet-stream');
    expect(headers.Urgency).toBe('high');
    expect(headers.Authorization).toMatch(/^vapid t=.+\..+\..+, k=/);
    expect(firstInit.body).toBeInstanceOf(Uint8Array);
    expect(JSON.stringify(data)).not.toContain(keys.privateKey);
  });

  test('marks invalid p256dh/auth keys as invalid_subscription without aborting others', async () => {
    const keys = await generateTestVapidKeys();
    const validSub = await generateTestSubscription();
    const env: Env = {
      PUSH_DISPATCH_SECRET: 'dispatch-secret',
      VAPID_PUBLIC_KEY: keys.publicKey,
      VAPID_PRIVATE_KEY: keys.privateKey,
      VAPID_SUBJECT: keys.subject,
    };

    const mockFetch = vi.fn(async () => new Response('', { status: 201 }));
    const req = new Request('https://relay.example/push', {
      method: 'POST',
      headers: { Authorization: 'Bearer dispatch-secret', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscriptions: [
          { endpoint: 'https://push.example/bad-key', p256dh: 'not-a-valid-key', auth: 'short' },
          { endpoint: 'https://push.example/ok', p256dh: validSub.p256dh, auth: validSub.auth },
        ],
        payload: { title: 'Roku Pack', body: 'Hello' },
      }),
    });

    const res = await dispatchPushRequest(req, env, mockFetch as unknown as typeof fetch);
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    expect(data.sent).toBe(1);
    expect(data.failed).toBe(1);
    expect(data.results[0]).toEqual({
      endpoint: 'https://push.example/bad-key',
      ok: false,
      status: 400,
      gone: false,
      error: 'invalid_subscription',
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  test('isExpoPushToken validates Expo push tokens strictly', () => {
    expect(isExpoPushToken('ExponentPushToken[abc123]')).toBe(true);
    expect(isExpoPushToken('ExpoPushToken[xyz-789]')).toBe(true);
    expect(isExpoPushToken('ExponentPushToken[bad token]')).toBe(false);
    expect(isExpoPushToken('https://fcm.googleapis.com/fcm/send/abc')).toBe(false);
    expect(isExpoPushToken('ExponentPushToken[missing-bracket')).toBe(false);
  });

  test('dispatches Expo push tokens, marks DeviceNotRegistered as gone, and handles mixed batches', async () => {
    const keys = await generateTestVapidKeys();
    const webSub = await generateTestSubscription();
    const env: Env = {
      PUSH_DISPATCH_SECRET: 'dispatch-secret',
      VAPID_PUBLIC_KEY: keys.publicKey,
      VAPID_PRIVATE_KEY: keys.privateKey,
      VAPID_SUBJECT: keys.subject,
    };

    const expoOk = 'ExponentPushToken[ok-device]';
    const expoGone = 'ExponentPushToken[unregistered-device]';
    const webEndpoint = 'https://push.example/web-ok';

    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://exp.host/--/api/v2/push/send') {
        const body = JSON.parse(String(init?.body)) as { to: string };
        if (body.to === expoGone) {
          return new Response(
            JSON.stringify({ data: { status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ data: { status: 'ok', id: 'ticket-1' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('', { status: 201 });
    });

    const req = new Request('https://relay.example/push', {
      method: 'POST',
      headers: { Authorization: 'Bearer dispatch-secret', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscriptions: [
          { endpoint: expoOk, p256dh: 'expo', auth: 'expo' },
          { endpoint: expoGone, p256dh: 'expo', auth: 'expo' },
          { endpoint: webEndpoint, p256dh: webSub.p256dh, auth: webSub.auth },
        ],
        payload: { title: 'Roku Pack', body: 'Nice lift!', type: 'kudos', url: '/activity' },
      }),
    });

    const res = await dispatchPushRequest(req, env, mockFetch as unknown as typeof fetch);
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      ok: boolean;
      sent: number;
      failed: number;
      goneEndpoints: string[];
    };
    expect(data.ok).toBe(true);
    expect(data.sent).toBe(2);
    expect(data.failed).toBe(1);
    expect(data.goneEndpoints).toEqual([expoGone]);
    expect(mockFetch).toHaveBeenCalledTimes(3);

    const firstExpoBody = JSON.parse(String((mockFetch.mock.calls[0][1] as RequestInit).body));
    expect(firstExpoBody).toEqual({
      to: expoOk,
      title: 'Roku Pack',
      body: 'Nice lift!',
      data: { url: '/activity', type: 'kudos' },
      sound: 'default',
      priority: 'high',
    });
  });
});
