import AsyncStorage from '@react-native-async-storage/async-storage';

import { ApiError, AuthError, createApiClient, NotMemberError, type ApiClient, type FeedItem, type FeedPage, type History } from './api-client';
import { clearIdToken, getIdToken, getSignedInUser } from './auth';
import { isOnline } from './connectivity';
import { getDemoBackend } from './demo/demo-backend';
import { DEMO_MODE } from './demo/demo-mode';
import { withKeyPrefix } from './demo/demo-storage';
import { createOutbox, type Outbox } from './outbox';
import { DEMO_KEY_PREFIX } from './storage-keys';

export type SyncResult = 'done' | 'offline' | 'needsSignIn' | 'notMember' | 'failed';

// Everything the screens use, on top of an API client (the real script, or demo mode's).
export function createServices(api: ApiClient) {
  const storage = DEMO_MODE ? withKeyPrefix(AsyncStorage, DEMO_KEY_PREFIX) : AsyncStorage;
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

  function describeError(error: unknown): SyncResult {
    if (error instanceof AuthError) {
      clearIdToken();
      return 'needsSignIn';
    }
    if (error instanceof NotMemberError) return 'notMember';
    return isOnline() ? 'failed' : 'offline';
  }

  const feedKey = () => {
    const user = getSignedInUser();
    return user ? `roku-pack.feed.${user.sub}` : null;
  };

  return {
    api,
    currentOutbox,
    describeError,

    async waitingEntries() {
      return (await currentOutbox()?.list()) ?? [];
    },

    async syncOutbox(): Promise<SyncResult> {
      const outbox = currentOutbox();
      if (!outbox) return 'needsSignIn';
      if ((await outbox.list()).length === 0) return 'done';
      if (!isOnline()) return 'offline';
      if (!getIdToken()) return 'needsSignIn';
      try {
        await outbox.send();
        return 'done';
      } catch (error) {
        return describeError(error);
      }
    },

    // The account's own rows for History and last time. Null when they cannot be read (signed out, offline,
    // or refused); the caller keeps what it already has, with no error shown.
    async readHistory(): Promise<History | null> {
      if (!getSignedInUser() || !getIdToken() || !isOnline()) return null;
      try {
        return await api.history();
      } catch {
        return null;
      }
    },

    // The first page is saved on the phone for this account, to show offline.
    async fetchFeed(cursor?: string | null): Promise<FeedPage> {
      const page = await api.feed(cursor);
      const key = feedKey();
      if (!cursor && key) await storage.setItem(key, JSON.stringify(page.items));
      return page;
    },

    async loadSavedFeed(): Promise<FeedItem[]> {
      const key = feedKey();
      const raw = key ? await storage.getItem(key) : null;
      return raw ? JSON.parse(raw) : [];
    },
  };
}

export type Services = ReturnType<typeof createServices>;

const API_URL = DEMO_MODE ? 'demo' : (process.env.EXPO_PUBLIC_ROKU_API_URL ?? '');

export const services = createServices(
  createApiClient({ url: API_URL, getIdToken, fetchFn: DEMO_MODE ? getDemoBackend().fetch : undefined }),
);

export { ApiError, AuthError, NotMemberError };
