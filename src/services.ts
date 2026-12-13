import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  ApiError,
  AuthError,
  createApiClient,
  NotMemberError,
  type ApiClient,
  type FeedItem,
  type History,
} from './api-client';
import { clearIdTokenIf, getIdToken, getSession, invalidateSession } from './auth';
import { isOnline } from './connectivity';
import { getDemoBackend } from './demo/demo-backend';
import { DEMO_MODE } from './demo/demo-mode';
import { withKeyPrefix, type RemovableStorage } from './demo/demo-storage';
import type { Entry } from './entry';
import { createOutbox, type Outbox } from './outbox';
import { DEMO_KEY_PREFIX } from './storage-keys';

// 'stale': the session changed while the request was in flight; the screen ignores it.
export type SyncResult = 'done' | 'offline' | 'needsSignIn' | 'notMember' | 'notConfigured' | 'failed' | 'stale';

// The session changed while a request was in flight; its answer was dropped.
export class AccountChangedError extends Error {}

// What one request belongs to: captured before any await, checked after each one.
type RequestContext = {
  sub: string;
  token: string | null;
  // Still the same session (same account, and no sign-in or sign-out since)?
  current(): boolean;
  // Throws AccountChangedError if not.
  check(): void;
};

function capture(): RequestContext | null {
  const session = getSession();
  if (!session) return null;
  const current = () => {
    const now = getSession();
    return !!now && now.sub === session.sub && now.generation === session.generation;
  };
  return {
    sub: session.sub,
    token: session.token,
    current,
    check() {
      if (!current()) throw new AccountChangedError();
    },
  };
}

const defaultStorage = (): RemovableStorage => (DEMO_MODE ? withKeyPrefix(AsyncStorage, DEMO_KEY_PREFIX) : AsyncStorage);

// Everything the screens use, on top of an API client (the real script, or demo mode's).
export function createServices(api: ApiClient, storage: RemovableStorage = defaultStorage()) {
  const outboxes = new Map<string, Outbox>();
  // The last good History rows per account, shared by History and last time.
  const historyBySub = new Map<string, History>();
  // Accounts denied in this run of the app: marked at once, before the stored mark is written.
  const deniedSubs = new Set<string>();
  // Storage work for one account runs one at a time (saving its feed copy, denial cleanup, clearing the
  // mark), so an older answer cannot write in the middle of a cleanup.
  const chains = new Map<string, Promise<unknown>>();
  function oneAtATimeFor<T>(sub: string, work: () => Promise<T>): Promise<T> {
    const run = (chains.get(sub) ?? Promise.resolve()).then(work);
    chains.set(sub, run.catch(() => {}));
    return run;
  }

  const feedKey = (sub: string) => `roku-pack.feed.${sub}`;
  const notMemberKey = (sub: string) => `roku-pack.notMember.${sub}`;

  // Each account has its own queue, so a second account never sends or sees the first account's entries.
  function outboxFor(sub: string): Outbox {
    let outbox = outboxes.get(sub);
    if (!outbox) {
      outbox = createOutbox(storage, `roku-pack.outbox.${sub}`, api);
      outboxes.set(sub, outbox);
    }
    return outbox;
  }

  const isMarked = async (sub: string) => deniedSubs.has(sub) || (await storage.getItem(notMemberKey(sub))) === 'true';
  const savedFeedFor = async (sub: string): Promise<FeedItem[]> => {
    const raw = await storage.getItem(feedKey(sub));
    return raw ? JSON.parse(raw) : [];
  };

  // The one place a denial is applied: that account's saved feed and rows are deleted and the answer
  // remembered. If it is the signed-in session, the session is invalidated, so older answers cannot
  // fill the screens again and the screens clear themselves.
  async function deny(ctx: RequestContext, wasCurrent: boolean) {
    // At once, before any await: from here no answer for this account fills a screen or a cache, and a
    // switch during the cleanup below cannot invalidate the new session.
    deniedSubs.add(ctx.sub);
    historyBySub.delete(ctx.sub);
    if (wasCurrent) invalidateSession();
    await oneAtATimeFor(ctx.sub, async () => {
      await storage.removeItem(feedKey(ctx.sub));
      await storage.setItem(notMemberKey(ctx.sub), 'true');
    });
  }

  // A failed request, for the account that made it. Throws AccountChangedError if that account is no
  // longer the signed-in session (after doing what applies to that account).
  async function handleError(error: unknown, ctx: RequestContext): Promise<SyncResult> {
    if (error instanceof AccountChangedError) throw error;
    const wasCurrent = ctx.current();
    let result: SyncResult;
    if (error instanceof NotMemberError) {
      await deny(ctx, wasCurrent);
      result = 'notMember';
    } else if (error instanceof AuthError) {
      // Only if the refused token is still the active one (not after a switch).
      if (ctx.token) clearIdTokenIf(ctx.token);
      result = 'needsSignIn';
    } else if (error instanceof ApiError && error.code === 'not_configured') {
      result = 'notConfigured';
    } else {
      result = isOnline() ? 'failed' : 'offline';
    }
    if (!wasCurrent) throw new AccountChangedError();
    return result;
  }

  // Asks the script whether the account of `ctx` is a member (after sign-in, or quietly while marked).
  // A member clears the mark; a non-member is denied as everywhere else. 'stale' if the session changed.
  async function checkMembership(ctx: RequestContext | null = capture()): Promise<SyncResult> {
    if (!ctx?.token) return 'needsSignIn';
    try {
      await api.whoami(ctx.token);
      ctx.check();
      await oneAtATimeFor(ctx.sub, async () => {
        if (!ctx.current()) return;
        deniedSubs.delete(ctx.sub);
        await storage.removeItem(notMemberKey(ctx.sub));
      });
      return ctx.current() ? 'done' : 'stale';
    } catch (error) {
      try {
        return await handleError(error, ctx);
      } catch {
        return 'stale';
      }
    }
  }

  // Marked "not a member", with a valid token: ask again quietly, for the session captured now.
  // True only if they are a member now and the session is still the same.
  async function recheckMembership(): Promise<boolean> {
    const ctx = capture();
    if (!ctx?.token) return false;
    const marked = await isMarked(ctx.sub);
    if (!ctx.current() || !marked) return false;
    return (await checkMembership(ctx)) === 'done' && ctx.current();
  }

  return {
    api,
    outboxFor,
    savedFeedFor,
    checkMembership: () => checkMembership(),
    recheckMembership,

    async isMarkedNotMember(sub = getSession()?.sub): Promise<boolean> {
      return !!sub && isMarked(sub);
    },

    async waitingEntries(): Promise<Entry[]> {
      const ctx = capture();
      return ctx ? outboxFor(ctx.sub).list() : [];
    },

    async failedEntries(): Promise<Entry[]> {
      const ctx = capture();
      return ctx ? outboxFor(ctx.sub).listFailed() : [];
    },

    async removeFailed(id: string) {
      const ctx = capture();
      if (ctx) await outboxFor(ctx.sub).removeFailed(id);
    },

    async syncOutbox(): Promise<SyncResult> {
      const ctx = capture();
      if (!ctx) return 'needsSignIn';
      const outbox = outboxFor(ctx.sub);
      try {
        const waiting = await outbox.list();
        ctx.check();
        if (waiting.length === 0) return 'done';
        if (!isOnline()) return 'offline';
        if (!ctx.token) return 'needsSignIn';
        // The whole drain uses this session's token and stops when the session changes.
        await outbox.send({ idToken: ctx.token, isCurrent: ctx.current });
        ctx.check();
        return 'done';
      } catch (error) {
        try {
          return await handleError(error, ctx);
        } catch {
          return 'stale';
        }
      }
    },

    // The account's own rows (History, and last time on Log), with what is still waiting. Throws
    // AccountChangedError if the session changed. rows is the last good copy when the read fails.
    async loadHistory(): Promise<{ result: SyncResult; rows: History | null; waiting: Entry[] }> {
      const ctx = capture();
      if (!ctx) return { result: 'needsSignIn', rows: null, waiting: [] };
      const waiting = await outboxFor(ctx.sub).list();
      ctx.check();
      const marked = await isMarked(ctx.sub);
      ctx.check();
      if (marked) return { result: 'notMember', rows: null, waiting };
      const kept = () => historyBySub.get(ctx.sub) ?? null;
      if (!isOnline()) return { result: 'offline', rows: kept(), waiting };
      if (!ctx.token) return { result: 'needsSignIn', rows: kept(), waiting };
      try {
        const rows = await api.history(ctx.token);
        ctx.check();
        historyBySub.set(ctx.sub, rows);
        return { result: 'done', rows, waiting };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, rows: result === 'notMember' ? null : kept(), waiting };
      }
    },

    // The feed's first page (or the saved copy offline). Throws AccountChangedError if the session changed.
    async loadFeed(): Promise<{ result: SyncResult; items: FeedItem[]; nextCursor: string | null }> {
      const ctx = capture();
      if (!ctx) return { result: 'needsSignIn', items: [], nextCursor: null };
      const marked = await isMarked(ctx.sub);
      ctx.check();
      if (marked) return { result: 'notMember', items: [], nextCursor: null };
      const saved = async (result: SyncResult) => {
        const items = await savedFeedFor(ctx.sub);
        ctx.check();
        return { result, items, nextCursor: null };
      };
      if (!isOnline()) return saved('offline');
      if (!ctx.token) return saved('needsSignIn');
      try {
        const page = await api.feed(null, ctx.token);
        ctx.check();
        // Saved for the account it was asked for, to show offline; not if it was denied meanwhile.
        await oneAtATimeFor(ctx.sub, async () => {
          if (!deniedSubs.has(ctx.sub) && ctx.current()) await storage.setItem(feedKey(ctx.sub), JSON.stringify(page.items));
        });
        ctx.check();
        return { result: 'done', items: page.items, nextCursor: page.nextCursor };
      } catch (error) {
        const result = await handleError(error, ctx);
        return result === 'notMember' ? { result, items: [], nextCursor: null } : saved(result);
      }
    },

    // The next page. Throws AccountChangedError if the session changed.
    async loadMoreFeed(cursor: string): Promise<{ result: SyncResult; items: FeedItem[]; nextCursor: string | null }> {
      const ctx = capture();
      if (!ctx?.token) return { result: 'needsSignIn', items: [], nextCursor: cursor };
      try {
        const page = await api.feed(cursor, ctx.token);
        ctx.check();
        return { result: 'done', items: page.items, nextCursor: page.nextCursor };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, items: [], nextCursor: result === 'notMember' ? null : cursor };
      }
    },

    // The Friends feed. Only a refresh the user asks for (↻ Refresh) re-checks a "not a member" mark, so the
    // session change that follows a denial does not ask again: at most one whoami per denial.
    async refreshFeed(options: { recheck: boolean }) {
      if (options.recheck && (await this.isMarkedNotMember())) await recheckMembership();
      return this.loadFeed();
    },
  };
}

export type Services = ReturnType<typeof createServices>;

const API_URL = DEMO_MODE ? 'demo' : (process.env.EXPO_PUBLIC_ROKU_API_URL ?? '');

export const services = createServices(
  createApiClient({ url: API_URL, getIdToken, fetchFn: DEMO_MODE ? getDemoBackend().fetch : undefined }),
);

export { ApiError, AuthError, NotMemberError };
