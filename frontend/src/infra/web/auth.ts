// Google sign-in for the web, using Google Identity Services ID tokens (openid email profile).
// The app sends the ID token with every request; the Apps Script backend verifies it with Google.
// The native app will swap this file for native Google Sign-In.

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const TOKEN_KEY = 'roku-pack.idToken';
const USER_KEY = 'roku-pack.user';
// Treat a token as expired a minute early so a request does not start with one about to lapse.
const EXPIRY_MARGIN_MS = 60_000;
// Give up on a quiet renewal Google never answers, so "Sign in again" shows soon.
const RENEW_TIMEOUT_MS = 5_000;

// picture: the Google profile picture's https address, if the token has one.
export type SignedInUser = { sub: string; email: string; name: string; picture?: string };
type StoredToken = { idToken: string; expiresAt: number };

type PromptNotification = { isNotDisplayed?(): boolean; isSkippedMoment?(): boolean };
type GoogleId = {
  initialize(config: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
    auto_select?: boolean;
    use_fedcm_for_prompt?: boolean;
  }): void;
  renderButton(element: unknown, options: Record<string, unknown>): void;
  prompt(listener?: (notification: PromptNotification) => void): void;
  disableAutoSelect(): void;
};
declare global {
  // eslint-disable-next-line no-var
  var google: { accounts: { id: GoogleId } } | undefined;
}

export class GoogleNotReadyError extends Error {}
export class SignInNotSetUpError extends Error {}

const CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
const notSetUp = () => new SignInNotSetUpError('Sign-in is not set up: missing client ID.');

function read<T>(key: string): T | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors (e.g. private mode or native runtime without localStorage).
  }
}

function removeStorage(key: string) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage errors.
  }
}

let token: StoredToken | null = read<StoredToken>(TOKEN_KEY);
let user: SignedInUser | null = read<SignedInUser>(USER_KEY);
let googleReady = false;
let loading: Promise<void> | null = null;
// A quiet renewal waiting for Google's answer.
let renewal: { resolve(idToken: string): void; reject(error: Error): void; promise: Promise<string> } | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
const signedInListeners = new Set<() => void>();
const sessionListeners = new Set<() => void>();
// Moves on with every sign-in, sign-out or invalidation, so a request can tell its session is gone
// (A → B → A included).
let generation = 0;

function sessionChanged() {
  generation += 1;
  for (const listener of sessionListeners) listener();
}

// Reads (does not verify) the ID token's payload: the backend does the verifying.
export function decodeIdToken(idToken: string): (SignedInUser & { exp: number }) | null {
  try {
    const payload = idToken.split('.')[1];
    const json = decodeURIComponent(escape(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))));
    const claims = JSON.parse(json);
    if (typeof claims.sub !== 'string' || typeof claims.email !== 'string' || typeof claims.exp !== 'number')
      return null;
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

function acceptCredential(idToken: string | undefined) {
  const claims = idToken ? decodeIdToken(idToken) : null;
  if (!idToken || !claims) return;
  token = { idToken, expiresAt: claims.exp * 1000 };
  user = {
    sub: claims.sub,
    email: claims.email,
    name: claims.name,
    ...(claims.picture && { picture: claims.picture }),
  };
  writeStorage(TOKEN_KEY, JSON.stringify(token));
  writeStorage(USER_KEY, JSON.stringify(user));
  renewal?.resolve(idToken);
  // Refresh quietly a few minutes before this token expires, so an open app never
  // falls into "Sign in again" mid-session. Failure just leaves the button as fallback.
  if (refreshTimer) clearTimeout(refreshTimer);
  const refreshInMs = token.expiresAt - Date.now() - 5 * 60_000;
  if (refreshInMs > 0) refreshTimer = setTimeout(() => void renewSignIn().catch(() => {}), refreshInMs);
  sessionChanged();
  for (const listener of signedInListeners) listener();
}

// Safe to call again (e.g. when back online); a failed load is retried.
export function loadGoogleIdentity(): Promise<void> {
  if (!CLIENT_ID) return Promise.reject(notSetUp());
  if (typeof document === 'undefined') {
    return Promise.reject(new GoogleNotReadyError('Google Identity Services requires a browser.'));
  }
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script') as HTMLScriptElement;
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.onerror = () => {
      script.remove();
      loading = null;
      reject(new Error('Could not load Google sign-in'));
    };
    script.onload = () => {
      globalThis.google!.accounts.id.initialize({
        client_id: CLIENT_ID,
        callback: (response) => acceptCredential(response.credential),
        // Lets Google sign a returning user in again without a tap, when it allows that.
        auto_select: true,
        use_fedcm_for_prompt: true,
      });
      googleReady = true;
      resolve();
    };
    document.head.appendChild(script);
  });
  return loading;
}

// Draws Google's own "Sign in with Google" button into a DOM element.
export function renderGoogleButton(element: unknown, scheme: 'light' | 'dark') {
  if (!googleReady) return;
  globalThis.google!.accounts.id.renderButton(element, {
    type: 'standard',
    theme: scheme === 'dark' ? 'filled_black' : 'outline',
    size: 'large',
    shape: 'pill',
    text: 'signin_with',
  });
}

// Stores a backend-issued long-lived session token for the currently signed-in account,
// without changing the session generation so in-flight requests for that same sign-in stay valid.
export function acceptSessionToken(sessionToken: string, expiresAt: number, expectedSub: string) {
  if (!user || user.sub !== expectedSub) return;
  if (
    typeof sessionToken !== 'string' ||
    !sessionToken ||
    !Number.isFinite(expiresAt) ||
    expiresAt <= Date.now() + EXPIRY_MARGIN_MS
  )
    return;
  token = { idToken: sessionToken, expiresAt };
  writeStorage(TOKEN_KEY, JSON.stringify(token));
  if (refreshTimer) {
    clearTimeout(refreshTimer);
    refreshTimer = null;
  }
}

// Called after each new sign-in. Returns a function that stops listening.
export function onSignedIn(listener: () => void): () => void {
  signedInListeners.add(listener);
  return () => signedInListeners.delete(listener);
}

export function getIdToken(): string | null {
  return token && Date.now() < token.expiresAt - EXPIRY_MARGIN_MS ? token.idToken : null;
}

// Who signed in on this phone last, even after the token has expired. Keys the outbox and saved data.
export const getSignedInUser = (): SignedInUser | null => user;

export type Session = { sub: string; email: string; token: string | null; generation: number };

// The signed-in account, its current token (null once expired) and the generation. A request captures this
// before any await and compares the generation after each one.
export function getSession(): Session | null {
  return user ? { sub: user.sub, email: user.email, token: getIdToken(), generation } : null;
}

// Called after every sign-in, sign-out or invalidation. Returns a function that stops listening.
export function onSessionChange(listener: () => void): () => void {
  sessionListeners.add(listener);
  return () => sessionListeners.delete(listener);
}

// Ends every request in flight for this session (e.g. after a denial), without signing out.
export function invalidateSession() {
  sessionChanged();
}

// A token the backend refused is forgotten only if it is still the active one (not after a switch).
export function clearIdTokenIf(refused: string) {
  if (token?.idToken === refused) clearIdToken();
}

// Forgets the token, not who the user is.
export function clearIdToken() {
  token = null;
  removeStorage(TOKEN_KEY);
}

// "Use another Google account": forgets who signed in and their token, and stops Google signing the
// same account in again by itself.
export function forgetSignedInUser() {
  token = null;
  user = null;
  removeStorage(TOKEN_KEY);
  removeStorage(USER_KEY);
  if (googleReady) globalThis.google!.accounts.id.disableAutoSelect();
  sessionChanged();
}

// Asks Google for a new token without a tap, if it allows (auto-select). Rejects otherwise, so the
// screen can show "Sign in again".
export async function renewSignIn(): Promise<string> {
  if (!CLIENT_ID) return Promise.reject(notSetUp());
  if (!googleReady) await loadGoogleIdentity();
  if (renewal) return renewal.promise;
  const promise = new Promise<string>((resolve, reject) => {
    let settled = false;
    const finish = (settle: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (renewal === thisRenewal) renewal = null;
      settle();
    };
    const thisRenewal = {
      resolve: (idToken: string) => finish(() => resolve(idToken)),
      reject: (error: Error) => finish(() => reject(error)),
      promise,
    };
    const timer = setTimeout(() => thisRenewal.reject(new Error('Google did not answer')), RENEW_TIMEOUT_MS);
    renewal = thisRenewal;
    globalThis.google!.accounts.id.prompt((notification) => {
      if (notification.isNotDisplayed?.() || notification.isSkippedMoment?.()) {
        thisRenewal.reject(new Error('Google did not sign in quietly'));
      }
    });
  });
  return promise;
}

// Message for a failed sign-in.
export function signInErrorMessage(error: unknown): string {
  if (error instanceof SignInNotSetUpError) return error.message;
  if (error instanceof GoogleNotReadyError) return 'Try again in a moment.';
  return 'Sign-in failed. Please try again.';
}

// No-ops / stubs on web so platform-agnostic imports share the same signature as native.
export function hydrateNativeAuth(): Promise<void> {
  return Promise.resolve();
}

export function signInWithGoogleNative(): Promise<void> {
  return Promise.reject(new GoogleNotReadyError('Native Google Sign-In is only available on Android and iOS.'));
}

export function isSignInCancelled(_error: unknown): boolean {
  return false;
}
