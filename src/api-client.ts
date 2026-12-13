import type { Entry, SetRow } from './entry';

// Calls to the Roku Pack Apps Script web app (backend/Code.js).

// One row of the `sets` tab.
export type HistorySet = SetRow & { entry_id: string };
export type History = { workouts: Entry[]; sets: HistorySet[] };

export type FeedItem = {
  id: string;
  author: string;
  isYou: boolean;
  date: string;
  created_at: string;
  raw_text: string;
  sets: SetRow[];
};
export type FeedPage = { items: FeedItem[]; nextCursor: string | null };

// The script refused the sign-in (missing, invalid or expired token).
export class AuthError extends Error {}
// Signed in, but not on the friends list.
export class NotMemberError extends Error {}
export class ApiError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

// Each call can take a token snapshot, so a request started for one account is sent with that account's token.
export type ApiClient = {
  whoami(idToken?: string): Promise<{ displayName: string }>;
  save(entry: Entry, idToken?: string): Promise<void>;
  history(idToken?: string): Promise<History>;
  feed(cursor?: string | null, idToken?: string): Promise<FeedPage>;
};

// The script refuses these for good: sending the same entry again will never work.
export const isPermanentRejection = (error: unknown) =>
  error instanceof ApiError && (error.code === 'bad_request' || error.code === 'conflict');

export function createApiClient(options: {
  url: string;
  getIdToken: () => string | null;
  // Looks up the global fetch at call time, not when the client is made.
  fetchFn?: typeof fetch;
}): ApiClient {
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));

  async function call(action: string, extra: Record<string, unknown>, tokenSnapshot?: string): Promise<any> {
    if (!options.url) throw new ApiError('not_configured');
    const idToken = tokenSnapshot ?? options.getIdToken();
    if (!idToken) throw new AuthError('No ID token');
    // text/plain is a "simple" request, so the browser sends no CORS preflight; Apps Script answers
    // through a redirect, which fetch follows.
    const res = await fetchFn(options.url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, idToken, ...extra }),
    });
    if (!res.ok) throw new ApiError(`http_${res.status}`);
    let data: any;
    try {
      data = await res.json();
    } catch {
      throw new ApiError('bad_response');
    }
    if (!data || typeof data !== 'object' || typeof data.ok !== 'boolean') throw new ApiError('bad_response');
    if (data.ok) return data;
    if (data.error === 'unauthenticated') throw new AuthError(data.error);
    if (data.error === 'not_member') throw new NotMemberError(data.error);
    throw new ApiError(typeof data.error === 'string' ? data.error : 'unknown');
  }

  return {
    async whoami(idToken) {
      const data = await call('whoami', {}, idToken);
      return { displayName: String(data.displayName) };
    },
    async save(entry, idToken) {
      await call('save', { entry }, idToken);
    },
    async history(idToken) {
      const data = await call('history', {}, idToken);
      return { workouts: data.workouts ?? [], sets: data.sets ?? [] };
    },
    async feed(cursor, idToken) {
      const data = await call('feed', cursor ? { cursor } : {}, idToken);
      return { items: data.items ?? [], nextCursor: data.nextCursor ?? null };
    },
  };
}
