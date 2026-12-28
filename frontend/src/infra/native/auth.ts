// Native Google Sign-In for Android & iOS (issue 162 Phase 2).
// Persists session token and user profile in AsyncStorage and uses @react-native-google-signin/google-signin.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GoogleSignin, statusCodes } from '@react-native-google-signin/google-signin';
import { Platform } from 'react-native';

const TOKEN_KEY = 'roku-pack.idToken';
const USER_KEY = 'roku-pack.user';
const EXPIRY_MARGIN_MS = 60_000;

export type SignedInUser = { sub: string; email: string; name: string; picture?: string };
type StoredToken = { idToken: string; expiresAt: number };
export type Session = { sub: string; email: string; token: string | null; generation: number };

export class GoogleNotReadyError extends Error {}
export class SignInNotSetUpError extends Error {}

const notSetUp = () => new SignInNotSetUpError('Sign-in is not set up: missing client ID.');

type SignInResponseLike = {
  type?: string;
  idToken?: string | null;
  data?: { idToken?: string | null } | null;
};

function extractIdToken(response: SignInResponseLike | null | undefined): string | null {
  if (!response) return null;
  if (typeof response.data?.idToken === 'string' && response.data.idToken) return response.data.idToken;
  if (typeof response.idToken === 'string' && response.idToken) return response.idToken;
  return null;
}

export function isSignInCancelled(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  return code === statusCodes.SIGN_IN_CANCELLED;
}

let token: StoredToken | null = null;
let user: SignedInUser | null = null;
let configured = false;
let hydrationPromise: Promise<void> | null = null;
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

async function persistSession(nextToken: StoredToken, nextUser: SignedInUser): Promise<void> {
  try {
    await Promise.all([
      AsyncStorage.setItem(TOKEN_KEY, JSON.stringify(nextToken)),
      AsyncStorage.setItem(USER_KEY, JSON.stringify(nextUser)),
    ]);
  } catch {
    // Ignore storage write failures so in-memory sign-in still succeeds.
  }
}

function saveCredential(idToken: string, notifySignedIn: boolean): Promise<boolean> {
  const claims = decodeIdToken(idToken);
  if (!claims) return Promise.resolve(false);
  token = { idToken, expiresAt: claims.exp * 1000 };
  user = {
    sub: claims.sub,
    email: claims.email,
    name: claims.name,
    ...(claims.picture && { picture: claims.picture }),
  };
  const write = persistSession(token, user);
  sessionChanged();
  if (notifySignedIn) {
    for (const listener of signedInListeners) listener();
  }
  return write.then(() => true);
}

// Loads stored token and user from AsyncStorage into memory once before checking getSignedInUser().
export function hydrateNativeAuth(): Promise<void> {
  if (!hydrationPromise) {
    const startGeneration = generation;
    hydrationPromise = (async () => {
      try {
        const [rawToken, rawUser] = await Promise.all([
          AsyncStorage.getItem(TOKEN_KEY),
          AsyncStorage.getItem(USER_KEY),
        ]);
        if (generation !== startGeneration) return;
        if (rawToken) {
          const parsedToken = JSON.parse(rawToken) as StoredToken;
          if (parsedToken && typeof parsedToken.idToken === 'string' && typeof parsedToken.expiresAt === 'number') {
            token = parsedToken;
          }
        }
        if (rawUser) {
          const parsedUser = JSON.parse(rawUser) as SignedInUser;
          if (parsedUser && typeof parsedUser.sub === 'string' && typeof parsedUser.email === 'string') {
            user = parsedUser;
          }
        }
      } catch {
        // Ignore corrupt or unreadable storage entries.
      }
    })();
  }
  return hydrationPromise;
}

export function loadGoogleIdentity(): Promise<void> {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
  if (!webClientId) return Promise.reject(notSetUp());
  if (!configured) {
    const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
    GoogleSignin.configure({
      webClientId,
      ...(iosClientId ? { iosClientId } : {}),
    });
    configured = true;
  }
  return Promise.resolve();
}

export function renderGoogleButton(_element: unknown, _scheme: 'light' | 'dark') {
  // No-op on native; GoogleSignInButton.native.tsx renders a native Pressable.
}

export async function signInWithGoogleNative(): Promise<void> {
  await loadGoogleIdentity();
  if (Platform.OS === 'android') {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  }
  const response = (await GoogleSignin.signIn()) as SignInResponseLike;
  if (response?.type === 'cancelled') return;
  const idToken = extractIdToken(response);
  if (!idToken) throw new GoogleNotReadyError('Google did not return an ID token.');
  const saved = await saveCredential(idToken, true);
  if (!saved) throw new Error('Invalid ID token returned by Google.');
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
  void AsyncStorage.setItem(TOKEN_KEY, JSON.stringify(token)).catch(() => {});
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
  void AsyncStorage.removeItem(TOKEN_KEY).catch(() => {});
}

export function forgetSignedInUser() {
  token = null;
  user = null;
  void Promise.all([AsyncStorage.removeItem(TOKEN_KEY), AsyncStorage.removeItem(USER_KEY)]).catch(() => {});
  void GoogleSignin.signOut().catch(() => {});
  sessionChanged();
}

export async function renewSignIn(): Promise<string> {
  await loadGoogleIdentity();
  const response = (await GoogleSignin.signInSilently()) as SignInResponseLike;
  const idToken = extractIdToken(response);
  if (!idToken) throw new GoogleNotReadyError('Google did not sign in quietly.');
  const saved = await saveCredential(idToken, false);
  if (!saved) throw new Error('Invalid ID token returned by Google.');
  return idToken;
}

export function signInErrorMessage(error: unknown): string {
  if (error instanceof SignInNotSetUpError) return error.message;
  if (error instanceof GoogleNotReadyError) return 'Try again in a moment.';
  return 'Sign-in failed. Please try again.';
}
