import type { Env } from './env.js';

export type RelayAuthResult = 'ok' | 'unconfigured' | 'unauthorized';

export type McpTokenResult =
  | { ok: true; idToken: string }
  | { ok: false; status: 401 | 503; error: string };

const encoder = new TextEncoder();

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization');
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

/**
 * Verifies `Authorization: Bearer <token>` against `RELAY_SHARED_SECRET`
 * using constant-time byte comparison. Fails closed if secret is blank/missing.
 */
export async function verifyRelaySecret(request: Request, secret: string | undefined): Promise<RelayAuthResult> {
  if (!secret || secret.trim().length === 0) {
    return 'unconfigured';
  }

  const token = extractBearerToken(request);
  if (!token) {
    return 'unauthorized';
  }

  const provided = encoder.encode(token);
  const expected = encoder.encode(secret);
  return constantTimeEqual(provided, expected) ? 'ok' : 'unauthorized';
}

/**
 * Resolves the caller's GAS `idToken` from `Authorization: Bearer <token>`.
 * - Missing/malformed Bearer header -> 401.
 * - If `MCP_AUTH_TOKEN` and `ROKU_SESSION_TOKEN` are configured and the Bearer token
 *   matches `MCP_AUTH_TOKEN` (constant-time), returns `ROKU_SESSION_TOKEN`.
 * - Otherwise forwards the Bearer token directly as `idToken` to GAS (e.g. `rp1.` session token).
 */
export function resolveMcpToken(request: Request, env: Env): McpTokenResult {
  const token = extractBearerToken(request);
  if (!token) {
    return { ok: false, status: 401, error: 'unauthorized' };
  }

  const staticAuth = env.MCP_AUTH_TOKEN?.trim();
  const staticSession = env.ROKU_SESSION_TOKEN?.trim();
  if (staticAuth && staticSession) {
    if (constantTimeEqual(encoder.encode(token), encoder.encode(staticAuth))) {
      return { ok: true, idToken: staticSession };
    }
  }

  return { ok: true, idToken: token };
}
