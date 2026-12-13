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

export type ApiClient = {
  whoami(): Promise<{ displayName: string }>;
  save(entry: Entry): Promise<void>;
  history(): Promise<History>;
  feed(cursor?: string | null): Promise<FeedPage>;
};

export function createApiClient(options: {
  url: string;
  getIdToken: () => string | null;
  // Looks up the global fetch at call time, not when the client is made.
  fetchFn?: typeof fetch;
}): ApiClient {
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));

  async function call(action: string, extra: Record<string, unknown> = {}): Promise<any> {
    if (!options.url) throw new ApiError('not_configured');
    const idToken = options.getIdToken();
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
    async whoami() {
      const data = await call('whoami');
      return { displayName: String(data.displayName) };
    },
    async save(entry) {
      await call('save', { entry });
    },
    async history() {
      const data = await call('history');
      return { workouts: data.workouts ?? [], sets: data.sets ?? [] };
    },
    async feed(cursor) {
      const data = await call('feed', cursor ? { cursor } : {});
      return { items: data.items ?? [], nextCursor: data.nextCursor ?? null };
    },
  };
}
