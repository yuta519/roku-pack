// Google sign-in for the web, using the Google Identity Services token client.
// The native app will swap this file for native Google Sign-In.

import { DEMO_MODE, DEMO_TOKEN } from './demo/demo-mode';
import { takeDemoSignInRefusal } from './demo/demo-sign-in';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const TOKEN_STORAGE_KEY = DEMO_MODE ? 'demo.roku-pack.token' : 'roku-pack.token';
// Treat a token as expired a minute early so a send does not start with one about to lapse.
const EXPIRY_MARGIN_MS = 60_000;

type StoredToken = { accessToken: string; expiresAt: number };

type TokenResponse = { access_token?: string; expires_in?: number; error?: string; state?: string };
type TokenClient = { requestAccessToken(options?: { prompt?: string; state?: string }): void };
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(config: {
            client_id: string;
            scope: string;
            callback: (response: TokenResponse) => void;
            error_callback?: (error: { type: string }) => void;
          }): TokenClient;
        };
      };
    };
  }
}

export class GoogleNotReadyError extends Error {}
export class SignInNotSetUpError extends Error {}

const CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
const notSetUp = () => new SignInNotSetUpError('Sign-in is not set up: missing client ID.');

let token: StoredToken | null = readStoredToken();
let tokenClient: TokenClient | null = null;
let loading: Promise<void> | null = null;
type TokenRequest = { state: string; promise: Promise<string>; resolve(token: string): void; reject(error: Error): void };
// One request and one popup at a time; `state` ties Google's reply to it.
// Google's error callback carries no state, but with one popup per request it can only be for the pending one.
let pendingRequest: TokenRequest | null = null;
let requestCount = 0;

function readStoredToken(): StoredToken | null {
  try {
    const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function finishRequest(response: TokenResponse) {
  const request = pendingRequest;
  // A late reply from an older popup is ignored.
  if (!request || response.state !== request.state) return;
  pendingRequest = null;
  if (!response.access_token || !response.expires_in) {
    request.reject(new Error(response.error ?? 'No access token'));
    return;
  }
  request.resolve(storeToken(response.access_token, response.expires_in));
}

function storeToken(accessToken: string, expiresInSeconds: number): string {
  token = { accessToken, expiresAt: Date.now() + expiresInSeconds * 1000 };
  localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(token));
  return accessToken;
}

function failRequest(error: { type: string }) {
  const request = pendingRequest;
  pendingRequest = null;
  request?.reject(new Error(error.type));
}

// Safe to call again (e.g. when back online); a failed load is retried.
export function loadGoogleIdentity(): Promise<void> {
  if (DEMO_MODE) return Promise.resolve();
  if (!CLIENT_ID) return Promise.reject(notSetUp());
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.onerror = () => {
      script.remove();
      loading = null;
      reject(new Error('Could not load Google sign-in'));
    };
    script.onload = () => {
      tokenClient = window.google!.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: SCOPE,
        callback: finishRequest,
        error_callback: failRequest,
      });
      resolve();
    };
    document.head.appendChild(script);
  });
  return loading;
}

export function getAccessToken(): string | null {
  return token && Date.now() < token.expiresAt - EXPIRY_MARGIN_MS ? token.accessToken : null;
}

// Call straight from a tap, before any await, or the browser may block Google's popup.
// Rejects with GoogleNotReadyError (and starts loading) if Google's script is not loaded yet.
export function requestAccessToken(): Promise<string> {
  if (DEMO_MODE) {
    if (takeDemoSignInRefusal()) return Promise.reject(new Error('Demo: sign-in refused'));
    return Promise.resolve(storeToken(DEMO_TOKEN, 3600));
  }
  if (!CLIENT_ID) return Promise.reject(notSetUp());
  if (!tokenClient) {
    loadGoogleIdentity().catch(() => {});
    return Promise.reject(new GoogleNotReadyError('Google sign-in is not loaded yet'));
  }
  // A second tap while waiting gets the same request, with no second popup.
  // If Google never reports on a popup, sign-in stays blocked until restart; check on real phones.
  if (pendingRequest) return pendingRequest.promise;
  let resolve!: (token: string) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<string>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  requestCount += 1;
  pendingRequest = { state: String(requestCount), promise, resolve, reject };
  tokenClient.requestAccessToken({ prompt: '', state: pendingRequest.state });
  return promise;
}

// Message for a failed sign-in tap.
export function signInErrorMessage(error: unknown): string {
  if (error instanceof SignInNotSetUpError) return error.message;
  if (error instanceof GoogleNotReadyError) return 'Try again in a moment.';
  return 'Sign-in failed. Please try again.';
}

export function clearAccessToken() {
  token = null;
  localStorage.removeItem(TOKEN_STORAGE_KEY);
}
