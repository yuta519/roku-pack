// React Native auth shell (issue 162).
// In-memory session state until Phase 2 wires native Google Sign-In + SecureStore.

const EXPIRY_MARGIN_MS = 60_000;

export type SignedInUser = { sub: string; email: string; name: string; picture?: string };
type StoredToken = { idToken: string; expiresAt: number };
export type Session = { sub: string; email: string; token: string | null; generation: number };

export class GoogleNotReadyError extends Error {}
export class SignInNotSetUpError extends Error {}

let token: StoredToken | null = null;
let user: SignedInUser | null = null;
const signedInListeners = new Set<() => void>();
const sessionListeners = new Set<() => void>();
let generation = 0;

function sessionChanged() {
  generation += 1;
  for (const listener of sessionListeners) listener();
}

function decodeBase64Url(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const base64 = padded + '='.repeat(padLen);
  if (typeof atob === 'function') {
    return decodeURIComponent(escape(atob(base64)));
  }
  const maybeBuffer = (
    globalThis as { Buffer?: { from(data: string, encoding: string): { toString(enc: string): string } } }
  ).Buffer;
  if (maybeBuffer) {
    return maybeBuffer.from(base64, 'base64').toString('utf8');
  }
  throw new Error('No base64 decoder available');
}

export function decodeIdToken(idToken: string): (SignedInUser & { exp: number }) | null {
  try {
    const payload = idToken.split('.')[1];
    if (!payload) return null;
    const claims = JSON.parse(decodeBase64Url(payload));
    if (typeof claims.sub !== 'string' || typeof claims.email !== 'string' || typeof claims.exp !== 'number') {
      return null;
    }
    const picture =
      typeof claims.picture === 'string' && claims.picture.startsWith('https://') ? claims.picture : undefined;
    return {
      sub: claims.sub,
      email: claims.email,
      name: typeof claims.name === 'string' ? claims.name : '',
      ...(picture && { picture }),
      exp: claims.exp,
    };
  } catch {
    return null;
  }
}

export function loadGoogleIdentity(): Promise<void> {
  return Promise.reject(new GoogleNotReadyError('Native Google Sign-In is not configured yet.'));
}

export function renderGoogleButton(_element: unknown, _scheme: 'light' | 'dark') {
  // No-op on native; Phase 2 renders a native Sign-In button.
}

export function acceptSessionToken(sessionToken: string, expiresAt: number, expectedSub: string) {
  if (!user || user.sub !== expectedSub) return;
  if (
    typeof sessionToken !== 'string' ||
    !sessionToken ||
    !Number.isFinite(expiresAt) ||
    expiresAt <= Date.now() + EXPIRY_MARGIN_MS
  ) {
    return;
  }
  token = { idToken: sessionToken, expiresAt };
}

export function onSignedIn(listener: () => void): () => void {
  signedInListeners.add(listener);
  return () => signedInListeners.delete(listener);
}

export function getIdToken(): string | null {
  return token && Date.now() < token.expiresAt - EXPIRY_MARGIN_MS ? token.idToken : null;
}

export const getSignedInUser = (): SignedInUser | null => user;

export function getSession(): Session | null {
  return user ? { sub: user.sub, email: user.email, token: getIdToken(), generation } : null;
}

export function onSessionChange(listener: () => void): () => void {
  sessionListeners.add(listener);
  return () => sessionListeners.delete(listener);
}

export function invalidateSession() {
  sessionChanged();
}

export function clearIdTokenIf(refused: string) {
  if (token?.idToken === refused) clearIdToken();
}

export function clearIdToken() {
  token = null;
}

export function forgetSignedInUser() {
  token = null;
  user = null;
  sessionChanged();
}

export async function renewSignIn(): Promise<string> {
  return Promise.reject(new GoogleNotReadyError('Native Google Sign-In is not configured yet.'));
}

export function signInErrorMessage(error: unknown): string {
  if (error instanceof SignInNotSetUpError) return error.message;
  if (error instanceof GoogleNotReadyError) return 'Try again in a moment.';
  return 'Sign-in failed. Please try again.';
}
