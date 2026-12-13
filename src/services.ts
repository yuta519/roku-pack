import AsyncStorage from '@react-native-async-storage/async-storage';

import { ApiError, AuthError, createApiClient, NotMemberError, type ApiClient, type FeedItem, type FeedPage, type History } from './api-client';
import { clearIdToken, getIdToken, getSignedInUser } from './auth';
import { isOnline } from './connectivity';
import { getDemoBackend } from './demo/demo-backend';
import { DEMO_MODE } from './demo/demo-mode';
import { withKeyPrefix, type RemovableStorage } from './demo/demo-storage';
import { createOutbox, type Outbox } from './outbox';
import { DEMO_KEY_PREFIX } from './storage-keys';

export type SyncResult = 'done' | 'offline' | 'needsSignIn' | 'notMember' | 'notConfigured' | 'failed';

// The signed-in account changed while a request was in flight; its answer was dropped.
export class AccountChangedError extends Error {}
// No account or no token on this phone: nothing was sent.
class NotSignedInError extends AuthError {}

// Everything the screens use, on top of an API client (the real script, or demo mode's).
export function createServices(api: ApiClient) {
  const storage: RemovableStorage = DEMO_MODE ? withKeyPrefix(AsyncStorage, DEMO_KEY_PREFIX) : AsyncStorage;
  const outboxes = new Map<string, Outbox>();

  // The outbox of the account signed in on this phone. Each account has its own, so a second account
  // never sends or sees the first account's entries.
  function currentOutbox(): Outbox | null {
    const user = getSignedInUser();
    if (!user) return null;
    let outbox = outboxes.get(user.sub);
    if (!outbox) {
      outbox = createOutbox(storage, `roku-pack.outbox.${user.sub}`, api);
      outboxes.set(user.sub, outbox);
    }
    return outbox;
  }

  // The account and token a request starts with; answers for an account that is no longer signed in are dropped.
  function startRequest() {
    const user = getSignedInUser();
    const idToken = getIdToken();
    if (!user || !idToken) throw new NotSignedInError('Not signed in');
    return {
      sub: user.sub,
      idToken,
      stillCurrent: () => getSignedInUser()?.sub === user.sub,
      check<T>(answer: T): T {
        if (getSignedInUser()?.sub !== user.sub) throw new AccountChangedError();
        return answer;
      },
    };
  }

  const feedKey = (sub: string) => `roku-pack.feed.${sub}`;
  const notMemberKey = (sub: string) => `roku-pack.notMember.${sub}`;

  // What a failed request means for the screen. No side effects.
  function describeError(error: unknown): SyncResult {
    if (error instanceof AuthError) return 'needsSignIn';
    if (error instanceof NotMemberError) return 'notMember';
    if (error instanceof ApiError && error.code === 'not_configured') return 'notConfigured';
    return isOnline() ? 'failed' : 'offline';
  }

  // describeError, plus what follows: a refused token is cleared; for a non-member, their saved feed is
  // deleted and the answer remembered, so the app opens at Sign in next time.
  async function handleError(error: unknown): Promise<SyncResult> {
    const result = describeError(error);
    // The script refused the token: forget it. (No token at all needs nothing cleared.)
    if (result === 'needsSignIn' && !(error instanceof NotSignedInError)) clearIdToken();
    const user = getSignedInUser();
    if (result === 'notMember' && user) {
      await storage.removeItem(feedKey(user.sub));
      await storage.setItem(notMemberKey(user.sub), 'true');
    }
    return result;
  }

  // The account's own rows for History. Throws on failure (AccountChangedError if the account changed).
  async function fetchHistory(): Promise<{ sub: string; rows: History }> {
    const request = startRequest();
    const rows = await api.history(request.idToken);
    return request.check({ sub: request.sub, rows });
  }

  return {
    api,
    currentOutbox,
    fetchHistory,
    describeError,
    handleError,

    async waitingEntries() {
      return (await currentOutbox()?.list()) ?? [];
    },

    async failedEntries() {
      return (await currentOutbox()?.listFailed()) ?? [];
    },

    async removeFailed(id: string) {
      await currentOutbox()?.removeFailed(id);
    },

    async syncOutbox(): Promise<SyncResult> {
      const outbox = currentOutbox();
      if (!outbox) return 'needsSignIn';
      if ((await outbox.list()).length === 0) return 'done';
      if (!isOnline()) return 'offline';
      if (!getIdToken()) return 'needsSignIn';
      try {
        const request = startRequest();
        // The whole drain uses this account's token, and stops if another account signs in.
        await outbox.send({ idToken: request.idToken, isCurrent: request.stillCurrent });
        return 'done';
      } catch (error) {
        return handleError(error);
      }
    },

    // The same for last time's numbers: null when they cannot be read, with no error shown.
    async readHistory(): Promise<{ sub: string; rows: History } | null> {
      if (!getSignedInUser() || !getIdToken() || !isOnline()) return null;
      try {
        return await fetchHistory();
      } catch {
        return null;
      }
    },

    // The first page is saved on the phone for the account it was asked for, to show offline.
    async fetchFeed(cursor?: string | null): Promise<{ sub: string; page: FeedPage }> {
      const request = startRequest();
      const page = request.check(await api.feed(cursor, request.idToken));
      if (!cursor) await storage.setItem(feedKey(request.sub), JSON.stringify(page.items));
      return { sub: request.sub, page };
    },

    async loadSavedFeed(): Promise<FeedItem[]> {
      const user = getSignedInUser();
      const raw = user ? await storage.getItem(feedKey(user.sub)) : null;
      return raw ? JSON.parse(raw) : [];
    },

    async isMarkedNotMember(): Promise<boolean> {
      const user = getSignedInUser();
      return !!user && (await storage.getItem(notMemberKey(user.sub))) === 'true';
    },

    // After a member answer (whoami): forget an earlier "not a member".
    async confirmMember() {
      const user = getSignedInUser();
      if (user) await storage.removeItem(notMemberKey(user.sub));
    },
  };
}

export type Services = ReturnType<typeof createServices>;

const API_URL = DEMO_MODE ? 'demo' : (process.env.EXPO_PUBLIC_ROKU_API_URL ?? '');

export const services = createServices(
  createApiClient({ url: API_URL, getIdToken, fetchFn: DEMO_MODE ? getDemoBackend().fetch : undefined }),
);

export { ApiError, AuthError, NotMemberError };
