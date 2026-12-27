import type { Added, OpenWorkout } from '@/domain/current-workout';
import {
  type ApiClient,
  ApiError,
  AuthError,
  type Exercise,
  type FeedItem,
  type History,
  NotMemberError,
  type Workout,
} from '@/infra/api-client';
import { acceptSessionToken, clearIdTokenIf, getSession, invalidateSession, renewSignIn } from '@/infra/auth';
import { isOnline } from '@/infra/connectivity';
import { createOutbox, type Outbox } from '@/infra/outbox';

// 'stale': the session changed while the request was in flight; the screen ignores it.
export type SyncResult = 'done' | 'offline' | 'needsSignIn' | 'notMember' | 'notConfigured' | 'failed' | 'stale';

// The session changed while a request was in flight; its answer was dropped.
export class AccountChangedError extends Error {}

// What one request belongs to: captured before any await, checked after each one.
export type RequestContext = {
  sub: string;
  token: string | null;
  // Still the same session (same account, and no sign-in or sign-out since)?
  current(): boolean;
  // Throws AccountChangedError if not.
  check(): void;
};

// An expired token is renewed quietly first (Google auto-select); only a refused
// renewal falls through to "Sign in again".
export async function captureFresh(): Promise<RequestContext | null> {
  const session = getSession();
  if (session && !session.token && isOnline()) await renewSignIn().catch(() => {});
  return capture();
}

export function capture(): RequestContext | null {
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

// How the open Workout is stored: `finishing` once Finish has begun, with what it sends.
export type StoredWorkout = OpenWorkout & {
  finishing?: { workout: Workout; exercises: Record<string, { name: string; category: string }> };
};

export type RemovableStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

export function createServiceCore(api: ApiClient, storage: RemovableStorage) {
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
    chains.set(
      sub,
      run.catch(() => {}),
    );
    return run;
  }

  const feedKey = (sub: string) => `roku-pack.feed.${sub}`;
  const historyKey = (sub: string) => `roku-pack.history.${sub}`;
  const notMemberKey = (sub: string) => `roku-pack.notMember.${sub}`;
  const exercisesKey = (sub: string) => `roku-pack.exercises.${sub}`;
  const workoutKey = (sub: string) => `roku-pack.workout.${sub}`;
  const trainingPlansKey = (sub: string) => `roku-pack.trainingPlans.${sub}`;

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
  async function readJson<T>(key: string, empty: T): Promise<T> {
    const raw = await storage.getItem(key);
    return raw ? JSON.parse(raw) : empty;
  }
  const savedFeedFor = (sub: string) => readJson<FeedItem[]>(feedKey(sub), []);
  const savedHistoryFor = (sub: string) => readJson<History | null>(historyKey(sub), null);
  const savedExercisesFor = (sub: string) => readJson<Exercise[]>(exercisesKey(sub), []);

  // The open Workout of an account; run inside oneAtATimeFor(sub). Finish first marks it "finishing" with what
  // it sends, then queues it, then removes it. A Workout found marked, or whose id is already queued or refused,
  // is finished: it is queued if it is not yet (a sent one is skipped by the script) and removed, never edited.
  async function readOpen(sub: string): Promise<OpenWorkout | null> {
    const stored = await readJson<StoredWorkout | null>(workoutKey(sub), null);
    if (!stored) return null;
    const outbox = outboxFor(sub);
    const known = [...(await outbox.list()), ...(await outbox.listFailed())].some((i) => i.id === stored.id);
    if (!stored.finishing && !known) return stored;
    if (stored.finishing && !known) await outbox.add({ kind: 'workout', id: stored.id, ...stored.finishing });
    await storage.removeItem(workoutKey(sub));
    return null;
  }

  // The open Workout of the account signed in now. Changes to it run one at a time for that account.
  async function changeWorkout<T extends { workout: OpenWorkout | null }>(
    change: (current: OpenWorkout | null) => T,
  ): Promise<T | null> {
    // Local-only: never wait on Google renewal to read/write the open workout.
    const ctx = capture();
    if (!ctx) return null;
    return oneAtATimeFor(ctx.sub, async () => {
      const result = change(await readOpen(ctx.sub));
      if (result.workout) await storage.setItem(workoutKey(ctx.sub), JSON.stringify(result.workout));
      else await storage.removeItem(workoutKey(ctx.sub));
      return result;
    });
  }
  async function addToWorkout(add: (w: OpenWorkout) => Added): Promise<Added> {
    let outcome: Added = { ok: false, error: 'Start a workout first.' };
    await changeWorkout((current) => {
      if (current) outcome = add(current);
      return { workout: outcome.ok ? outcome.workout : current };
    });
    return outcome;
  }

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
      await storage.removeItem(historyKey(ctx.sub));
      await storage.removeItem(exercisesKey(ctx.sub));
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
      const who = await api.whoami(ctx.token);
      ctx.check();
      if (who.sessionToken && who.sessionExpiresAt) {
        acceptSessionToken(who.sessionToken, who.sessionExpiresAt, ctx.sub);
      }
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
    const ctx = await captureFresh();
    if (!ctx?.token) return false;
    const marked = await isMarked(ctx.sub);
    if (!ctx.current() || !marked) return false;
    return (await checkMembership(ctx)) === 'done' && ctx.current();
  }

  async function runOnlineMutation<T>(
    fn: (ctx: RequestContext & { token: string }) => Promise<T>,
  ): Promise<{ result: SyncResult; value?: T }> {
    const ctx = await captureFresh();
    if (!ctx) return { result: 'needsSignIn' };
    if (!isOnline()) return { result: 'offline' };
    if (!ctx.token) return { result: 'needsSignIn' };
    try {
      const value = await fn(ctx as RequestContext & { token: string });
      ctx.check();
      return { result: 'done', value };
    } catch (error) {
      return { result: await handleError(error, ctx) };
    }
  }

  return {
    storage,
    historyBySub,
    deniedSubs,
    oneAtATimeFor,
    feedKey,
    historyKey,
    notMemberKey,
    exercisesKey,
    workoutKey,
    trainingPlansKey,
    outboxFor,
    isMarked,
    readJson,
    savedFeedFor,
    savedHistoryFor,
    savedExercisesFor,
    readOpen,
    changeWorkout,
    addToWorkout,
    handleError,
    checkMembership,
    recheckMembership,
    runOnlineMutation,
  };
}

export type ServiceCore = ReturnType<typeof createServiceCore>;
