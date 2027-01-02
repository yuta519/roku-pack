import { verifyRelaySecret } from './auth.js';
import type { Env } from './env.js';

export interface PushSubscriptionTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  type?: string;
}

export interface PushDeliveryResult {
  endpoint: string;
  ok: boolean;
  status: number;
  gone: boolean;
  error?: string;
}

const MAX_SUBSCRIPTIONS_PER_REQUEST = 50;
const encoder = new TextEncoder();

function json(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padding = '='.repeat((4 - (normalized.length % 4)) % 4);
  const raw = atob(normalized + padding);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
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

async function hkdfExtract(
  salt: Uint8Array<ArrayBuffer>,
  ikm: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  return hmacSha256(salt, ikm);
}

async function hkdfExpand(
  prk: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  length: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const block = await hmacSha256(prk, concatBytes(info, new Uint8Array([0x01])));
  return block.slice(0, length);
}

const AES128GCM_RECORD_SIZE = 4096;

export async function encryptWebPushPayload(
  plaintext: Uint8Array,
  p256dhBase64Url: string,
  authBase64Url: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublic = base64UrlToBytes(p256dhBase64Url.trim());
  if (uaPublic.byteLength !== 65 || uaPublic[0] !== 0x04) {
    throw new Error('Invalid subscriber p256dh key: expected 65-byte uncompressed P-256 public key');
  }
  const authSecret = base64UrlToBytes(authBase64Url.trim());
  if (authSecret.byteLength !== 16) {
    throw new Error('Invalid subscriber auth secret: expected 16 bytes');
  }

  const uaPublicKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);

  const asKeyPair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', asKeyPair.publicKey));

  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: uaPublicKey }, asKeyPair.privateKey, 256),
  );
  const salt = crypto.getRandomValues(new Uint8Array(16));

  const prkKey = await hkdfExtract(authSecret, ecdhSecret);
  const keyInfo = concatBytes(encoder.encode('WebPush: info\0'), uaPublic, asPublic);
  const ikm = await hkdfExpand(prkKey, keyInfo, 32);

  const prk = await hkdfExtract(salt, ikm);
  const cek = await hkdfExpand(prk, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdfExpand(prk, encoder.encode('Content-Encoding: nonce\0'), 12);

  const padded = concatBytes(plaintext, new Uint8Array([0x02]));
  const cekKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, cekKey, padded));

  const header = new Uint8Array(16 + 4 + 1 + 65);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, AES128GCM_RECORD_SIZE, false);
  header[20] = 65;
  header.set(asPublic, 21);

  return concatBytes(header, ciphertext);
}

export function isExpoPushToken(endpoint: string): boolean {
  if (typeof endpoint !== 'string') return false;
  const trimmed = endpoint.trim();
  if (!trimmed || trimmed.length > 256 || /\s/.test(trimmed)) return false;
  return (trimmed.startsWith('ExponentPushToken[') || trimmed.startsWith('ExpoPushToken[')) && trimmed.endsWith(']');
}

const EXPO_PUSH_API_URL = 'https://exp.host/--/api/v2/push/send';

export function isValidHttpsEndpoint(endpoint: string): boolean {
  if (typeof endpoint !== 'string') return false;
  const trimmed = endpoint.trim();
  if (!trimmed || trimmed.length > 2048 || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isVapidConfigured(env: Env): boolean {
  return Boolean(env.VAPID_PUBLIC_KEY?.trim() && env.VAPID_PRIVATE_KEY?.trim() && env.VAPID_SUBJECT?.trim());
}

export async function buildVapidJwt(
  audience: string,
  subject: string,
  privateKeyBase64Url: string,
  publicKeyBase64Url: string,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<string | null> {
  try {
    const pubBytes = base64UrlToBytes(publicKeyBase64Url.trim());
    if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) return null;
    const x = bytesToBase64Url(pubBytes.slice(1, 33));
    const y = bytesToBase64Url(pubBytes.slice(33, 65));

    const key = await crypto.subtle.importKey(
      'jwk',
      { kty: 'EC', crv: 'P-256', x, y, d: privateKeyBase64Url.trim(), ext: false },
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign'],
    );

    const header = bytesToBase64Url(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
    const payload = bytesToBase64Url(
      encoder.encode(JSON.stringify({ aud: audience, exp: nowSec + 43200, sub: subject.trim() })),
    );
    const signingInput = `${header}.${payload}`;
    const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(signingInput));
    return `${signingInput}.${bytesToBase64Url(new Uint8Array(sig))}`;
  } catch {
    return null;
  }
}

export async function dispatchPushRequest(
  request: Request,
  env: Env,
  fetchFn: typeof fetch = fetch,
): Promise<Response> {
  const auth = await verifyRelaySecret(request, env.PUSH_DISPATCH_SECRET);
  if (auth === 'unconfigured') return json({ ok: false, error: 'push_unconfigured' }, 503);
  if (auth === 'unauthorized') return json({ ok: false, error: 'unauthorized' }, 401);

  if (!isVapidConfigured(env)) {
    return json({ ok: false, error: 'vapid_unconfigured' }, 503);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'invalid_json' }, 400);
  }

  if (!body || typeof body !== 'object') {
    return json({ ok: false, error: 'bad_request' }, 400);
  }

  const { subscriptions, payload } = body as {
    subscriptions?: unknown;
    payload?: unknown;
  };

  if (
    !Array.isArray(subscriptions) ||
    subscriptions.length === 0 ||
    subscriptions.length > MAX_SUBSCRIPTIONS_PER_REQUEST
  ) {
    return json({ ok: false, error: 'bad_request' }, 400);
  }
  if (
    !payload ||
    typeof payload !== 'object' ||
    typeof (payload as PushPayload).title !== 'string' ||
    !(payload as PushPayload).title.trim()
  ) {
    return json({ ok: false, error: 'bad_request' }, 400);
  }

  const safePayload: PushPayload = {
    title: (payload as PushPayload).title.trim().slice(0, 120),
    body: typeof (payload as PushPayload).body === 'string' ? (payload as PushPayload).body.trim().slice(0, 240) : '',
    url: typeof (payload as PushPayload).url === 'string' ? (payload as PushPayload).url!.trim().slice(0, 512) : '/',
    type:
      typeof (payload as PushPayload).type === 'string'
        ? (payload as PushPayload).type!.trim().slice(0, 64)
        : undefined,
  };

  const vapidPublicKey = env.VAPID_PUBLIC_KEY!.trim();
  const vapidPrivateKey = env.VAPID_PRIVATE_KEY!.trim();
  const vapidSubject = env.VAPID_SUBJECT!.trim();
  const plaintextBytes = encoder.encode(JSON.stringify(safePayload));

  const results: PushDeliveryResult[] = [];
  const goneEndpoints: string[] = [];
  let sent = 0;
  let failed = 0;

  for (const rawSub of subscriptions) {
    const sub = rawSub as Partial<PushSubscriptionTarget> | null;
    const endpoint = typeof sub?.endpoint === 'string' ? sub.endpoint.trim() : '';
    const p256dh = typeof sub?.p256dh === 'string' ? sub.p256dh.trim() : '';
    const authKey = typeof sub?.auth === 'string' ? sub.auth.trim() : '';

    if (isExpoPushToken(endpoint)) {
      try {
        const res = await fetchFn(EXPO_PUSH_API_URL, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            to: endpoint,
            title: safePayload.title,
            body: safePayload.body,
            data: {
              url: safePayload.url ?? '/',
              ...(safePayload.type ? { type: safePayload.type } : {}),
            },
            sound: 'default',
            priority: 'high',
          }),
        });
        let ticket: { status?: string; details?: { error?: string } } | null = null;
        try {
          const parsed = (await res.json()) as { data?: { status?: string; details?: { error?: string } } };
          ticket = parsed?.data ?? null;
        } catch {
          ticket = null;
        }
        const ticketError = ticket?.details?.error;
        const gone = res.status === 404 || res.status === 410 || ticketError === 'DeviceNotRegistered';
        if (gone) goneEndpoints.push(endpoint);
        if (res.ok && ticket?.status !== 'error') {
          sent++;
          results.push({ endpoint, ok: true, status: res.status, gone: false });
        } else {
          failed++;
          results.push({
            endpoint,
            ok: false,
            status: res.status,
            gone,
            ...(ticketError ? { error: ticketError } : {}),
          });
        }
      } catch {
        failed++;
        results.push({ endpoint, ok: false, status: 0, gone: false, error: 'fetch_error' });
      }
      continue;
    }

    if (!isValidHttpsEndpoint(endpoint) || !p256dh || !authKey) {
      failed++;
      results.push({ endpoint, ok: false, status: 400, gone: false, error: 'invalid_subscription' });
      continue;
    }

    let encryptedBody: Uint8Array<ArrayBuffer>;
    try {
      encryptedBody = await encryptWebPushPayload(plaintextBytes, p256dh, authKey);
    } catch {
      failed++;
      results.push({ endpoint, ok: false, status: 400, gone: false, error: 'invalid_subscription' });
      continue;
    }

    const audience = new URL(endpoint).origin;
    const jwt = await buildVapidJwt(audience, vapidSubject, vapidPrivateKey, vapidPublicKey);
    if (!jwt) {
      return json({ ok: false, error: 'vapid_invalid' }, 503);
    }

    try {
      const res = await fetchFn(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Encoding': 'aes128gcm',
          TTL: '86400',
          Urgency: 'high',
          Authorization: `vapid t=${jwt}, k=${vapidPublicKey}`,
        },
        body: encryptedBody,
      });
      const gone = res.status === 404 || res.status === 410;
      if (gone) goneEndpoints.push(endpoint);
      if (res.ok) {
        sent++;
        results.push({ endpoint, ok: true, status: res.status, gone: false });
      } else {
        failed++;
        results.push({ endpoint, ok: false, status: res.status, gone });
      }
    } catch {
      failed++;
      results.push({ endpoint, ok: false, status: 0, gone: false, error: 'fetch_error' });
    }
  }

  return json({ ok: true, sent, failed, goneEndpoints, results }, 200);
}
