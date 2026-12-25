export type RelayAuthResult = 'ok' | 'unconfigured' | 'unauthorized';

const encoder = new TextEncoder();

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

/**
 * Verifies `Authorization: Bearer <token>` against `RELAY_SHARED_SECRET`
 * using constant-time byte comparison. Fails closed if secret is blank/missing.
 */
export async function verifyRelaySecret(request: Request, secret: string | undefined): Promise<RelayAuthResult> {
  if (!secret || secret.trim().length === 0) {
    return 'unconfigured';
  }

  const header = request.headers.get('Authorization');
  if (!header) {
    return 'unauthorized';
  }

  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return 'unauthorized';
  }

  const provided = encoder.encode(match[1]);
  const expected = encoder.encode(secret);
  return constantTimeEqual(provided, expected) ? 'ok' : 'unauthorized';
}
