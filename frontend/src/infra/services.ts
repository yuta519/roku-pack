import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import type { PersistedBadgeUnlocks } from '@/domain/badges';
import type { Category } from '@/domain/categories';
import {
  type CommunitiesState,
  type Community,
  type CommunityEvent,
  type CommunityEventRsvp,
  type CommunityVisibility,
  sanitizeCommunitiesState,
} from '@/domain/communities';
import { type CommunityState, type RsvpStatus, sanitizeCommunityState } from '@/domain/community';
import {
  type Added,
  addSets,
  addVoiceNote,
  addVoiceNotes,
  duplicateItem,
  finishWorkout,
  type NewSet,
  type OpenWorkout,
  removeItem,
  startWorkout,
} from '@/domain/current-workout';
import {
  type EditableMemberProfile,
  sanitizeEditableProfile,
  type VisibleProfileSnapshot,
} from '@/domain/editable-profile';
import { findSameName, mergeCatalog, normaliseName } from '@/domain/exercises';
import { WORKOUT_LIMITS } from '@/domain/limits';
import type { CreatedMcpToken, McpScope, McpTokenRecord } from '@/domain/mcp-tokens';
import type { PetProfile, PetSpecies } from '@/domain/pet/pet';
import type { PartnerProgressMap, PartnerSkinId } from '@/domain/pet/skins';
import type { CreateTrainingPlanInput, TrainingPlan, UpdateTrainingPlanInput } from '@/domain/training-plans';
import {
  type ApiClient,
  ApiError,
  AuthError,
  createApiClient,
  type Exercise,
  type FeedItem,
  type History,
  type NotificationPrefs,
  type NotificationsPage,
  NotMemberError,
  type PushSubscriptionInput,
  type PushSubscriptionStatus,
  type ReactionEmoji,
  type Workout,
  type WorkoutCard,
  type WorkoutComment,
  type WorkoutSet,
} from '@/infra/api-client';
import {
  acceptSessionToken,
  clearIdTokenIf,
  getIdToken,
  getSession,
  invalidateSession,
  renewSignIn,
} from '@/infra/auth';
import { loadCommunitiesState, saveCommunitiesState } from '@/infra/communities-storage';
import { loadCommunityState, saveCommunityState } from '@/infra/community-storage';
import { isOnline } from '@/infra/connectivity';
import { loadEditableProfile, saveEditableProfile } from '@/infra/editable-profile-storage';
import { cardFromQueued, createOutbox, type FailedItem, type Outbox, type OutboxItem } from '@/infra/outbox';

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

// An expired token is renewed quietly first (Google auto-select); only a refused
// renewal falls through to "Sign in again".
async function captureFresh(): Promise<RequestContext | null> {
  const session = getSession();
  if (session && !session.token && isOnline()) await renewSignIn().catch(() => {});
  return capture();
}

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

// How the open Workout is stored: `finishing` once Finish has begun, with what it sends.
type StoredWorkout = OpenWorkout & {
  finishing?: { workout: Workout; exercises: Record<string, { name: string; category: string }> };
};

const waitingExercises = (items: OutboxItem[]) => items.flatMap((i) => (i.kind === 'exercise' ? [i.exercise] : []));

export type RemovableStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

// Everything the screens use, on top of an API client.
export function createServices(api: ApiClient, storage: RemovableStorage = AsyncStorage) {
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
    api,
    outboxFor,
    savedFeedFor,
    checkMembership: () => checkMembership(),
    recheckMembership,

    async isMarkedNotMember(sub = getSession()?.sub): Promise<boolean> {
      return !!sub && isMarked(sub);
    },

    async waitingItems(): Promise<OutboxItem[]> {
      const ctx = capture();
      return ctx ? outboxFor(ctx.sub).list() : [];
    },

    async failedItems(): Promise<FailedItem[]> {
      const ctx = capture();
      return ctx ? outboxFor(ctx.sub).listFailed() : [];
    },

    async removeFailed(id: string) {
      const ctx = capture();
      if (ctx) await outboxFor(ctx.sub).removeFailed(id);
    },

    async syncOutbox(): Promise<SyncResult> {
      const ctx = await captureFresh();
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

    // The account's own Workouts (History, and last time on Log), with the finished ones still waiting.
    // Throws AccountChangedError if the session changed. rows is the last good copy when the read fails.
    async loadHistory(): Promise<{ result: SyncResult; rows: History | null; waiting: WorkoutCard[] }> {
      const ctx = await captureFresh();
      if (!ctx) return { result: 'needsSignIn', rows: null, waiting: [] };
      const items = await outboxFor(ctx.sub).list();
      ctx.check();
      const waiting = items.flatMap((i) => (i.kind === 'workout' ? [cardFromQueued(i)] : []));
      const marked = await isMarked(ctx.sub);
      ctx.check();
      if (marked) return { result: 'notMember', rows: null, waiting };
      // The last good copy is kept on the phone, so History still shows workouts
      // when the token has expired and Google will not renew it quietly.
      const kept = async () => historyBySub.get(ctx.sub) ?? (await savedHistoryFor(ctx.sub));
      if (!isOnline()) return { result: 'offline', rows: await kept(), waiting };
      if (!ctx.token) return { result: 'needsSignIn', rows: await kept(), waiting };
      try {
        const rows = await api.history(ctx.token);
        ctx.check();
        historyBySub.set(ctx.sub, rows);
        await oneAtATimeFor(ctx.sub, async () => {
          if (!deniedSubs.has(ctx.sub)) await storage.setItem(historyKey(ctx.sub), JSON.stringify(rows));
        });
        ctx.check();
        return { result: 'done', rows, waiting };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, rows: result === 'notMember' ? null : await kept(), waiting };
      }
    },

    // The group's catalog with the exercises still waiting, and the ids swapped since. The last copy is used
    // offline. Throws AccountChangedError if the session changed.
    async loadExercises(): Promise<{ result: SyncResult; exercises: Exercise[]; aliases: Record<string, string> }> {
      const ctx = await captureFresh();
      if (!ctx) return { result: 'needsSignIn', exercises: [], aliases: {} };
      const outbox = outboxFor(ctx.sub);
      const [items, aliases, marked] = [await outbox.list(), await outbox.aliases(), await isMarked(ctx.sub)];
      ctx.check();
      if (marked) return { result: 'notMember', exercises: [], aliases: {} };
      const withWaiting = (loaded: Exercise[]) => mergeCatalog(loaded, waitingExercises(items));
      const saved = async (result: SyncResult) => {
        const loaded = await savedExercisesFor(ctx.sub);
        ctx.check();
        return { result, exercises: withWaiting(loaded), aliases };
      };
      if (!isOnline()) return saved('offline');
      if (!ctx.token) return saved('needsSignIn');
      try {
        const loaded = await api.exercises(ctx.token);
        ctx.check();
        await oneAtATimeFor(ctx.sub, async () => {
          if (!deniedSubs.has(ctx.sub) && ctx.current())
            await storage.setItem(exercisesKey(ctx.sub), JSON.stringify(loaded));
        });
        ctx.check();
        return { result: 'done', exercises: withWaiting(loaded), aliases };
      } catch (error) {
        const result = await handleError(error, ctx);
        return result === 'notMember' ? { result, exercises: [], aliases: {} } : saved(result);
      }
    },

    // "+ Add exercise": the existing one if the category has the name (ignoring case and spaces), otherwise a
    // new one queued for everyone. Works offline; the caller syncs.
    async addExercise(
      category: Category,
      typed: string,
      typedJa = '',
    ): Promise<{ ok: true; exercise: Exercise } | { ok: false; error: string }> {
      const name = normaliseName(typed);
      const name_ja = normaliseName(typedJa);
      if (!name) return { ok: false, error: 'Give the exercise a name.' };
      if (name.length > WORKOUT_LIMITS.exerciseNameChars || name_ja.length > WORKOUT_LIMITS.exerciseNameChars) {
        return { ok: false, error: `Exercise names are at most ${WORKOUT_LIMITS.exerciseNameChars} characters.` };
      }
      const ctx = capture();
      if (!ctx) return { ok: false, error: 'Sign in first.' };
      const outbox = outboxFor(ctx.sub);
      const known = mergeCatalog(await savedExercisesFor(ctx.sub), waitingExercises(await outbox.list()));
      const same =
        findSameName(known, category, name) ?? (name_ja ? findSameName(known, category, name_ja) : undefined);
      if (same) return { ok: true, exercise: same };
      const exercise: Exercise = { id: randomUUID(), category, name, ...(name_ja ? { name_ja } : {}) };
      await outbox.add({ kind: 'exercise', id: exercise.id, exercise });
      return { ok: true, exercise };
    },

    async openWorkout(): Promise<OpenWorkout | null> {
      const ctx = capture();
      return ctx ? oneAtATimeFor(ctx.sub, () => readOpen(ctx.sub)) : null;
    },

    // Starts a Workout on the phone, or gives back the one already open.
    async startWorkout(): Promise<OpenWorkout | null> {
      const result = await changeWorkout((current) => ({ workout: current ?? startWorkout(new Date()) }));
      return result?.workout ?? null;
    },

    addVoiceNote: (text: string) => addToWorkout((w) => addVoiceNote(w, text, new Date())),
    addVoiceNotes: (texts: string[]) => addToWorkout((w) => addVoiceNotes(w, texts, new Date())),
    addSets: (sets: NewSet[]) => addToWorkout((w) => addSets(w, sets, new Date())),
    repeatWorkoutItem: (itemId: string) => addToWorkout((w) => duplicateItem(w, itemId, new Date())),

    async removeWorkoutItem(itemId: string): Promise<OpenWorkout | null> {
      const result = await changeWorkout((current) => ({ workout: current && removeItem(current, itemId) }));
      return result?.workout ?? null;
    },

    async discardWorkout() {
      await changeWorkout(() => ({ workout: null }));
    },

    // Queues the whole Workout and closes it. The caller syncs.
    async finishWorkout(): Promise<{ ok: true } | { ok: false; error: string }> {
      const ctx = capture();
      if (!ctx) return { ok: false, error: 'Sign in first.' };
      let outcome: { ok: true } | { ok: false; error: string } = { ok: false, error: 'Start a workout first.' };
      await oneAtATimeFor(ctx.sub, async () => {
        const current = await readOpen(ctx.sub);
        if (!current) return;
        const finished = finishWorkout(current, Date.now());
        if (!finished.ok) {
          outcome = finished;
          return;
        }
        const sent = { workout: finished.workout, exercises: finished.exercises };
        // Marked first, so a stop at any point after this ends it as finished (see readOpen).
        const marked: StoredWorkout = { ...current, finishing: sent };
        await storage.setItem(workoutKey(ctx.sub), JSON.stringify(marked));
        await outboxFor(ctx.sub).add({ kind: 'workout', id: current.id, ...sent });
        await storage.removeItem(workoutKey(ctx.sub));
        outcome = { ok: true };
      });
      return outcome;
    },

    // The feed's first page (or the saved copy offline). Throws AccountChangedError if the session changed.
    async loadFeed(): Promise<{
      result: SyncResult;
      items: FeedItem[];
      nextCursor: string | null;
      memberProfiles?: Record<string, VisibleProfileSnapshot>;
    }> {
      const ctx = await captureFresh();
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
          if (!deniedSubs.has(ctx.sub) && ctx.current())
            await storage.setItem(feedKey(ctx.sub), JSON.stringify(page.items));
        });
        ctx.check();
        return { result: 'done', items: page.items, nextCursor: page.nextCursor, memberProfiles: page.memberProfiles };
      } catch (error) {
        const result = await handleError(error, ctx);
        return result === 'notMember' ? { result, items: [], nextCursor: null } : saved(result);
      }
    },

    // The next page. Throws AccountChangedError if the session changed.
    async loadMoreFeed(cursor: string): Promise<{
      result: SyncResult;
      items: FeedItem[];
      nextCursor: string | null;
      memberProfiles?: Record<string, VisibleProfileSnapshot>;
    }> {
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn', items: [], nextCursor: cursor };
      try {
        const page = await api.feed(cursor, ctx.token);
        ctx.check();
        return { result: 'done', items: page.items, nextCursor: page.nextCursor, memberProfiles: page.memberProfiles };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, items: [], nextCursor: result === 'notMember' ? null : cursor };
      }
    },

    // The Activity feed. Only a refresh the user asks for (↻ Refresh) re-checks a "not a member" mark, so the
    // session change that follows a denial does not ask again: at most one whoami per denial.
    async refreshFeed(options: { recheck: boolean }) {
      if (options.recheck && (await this.isMarkedNotMember())) await recheckMembership();
      return this.loadFeed();
    },

    async convertWorkoutVoiceNotes(workoutId: string): Promise<{ result: SyncResult; converted: number }> {
      const res = await runOnlineMutation(async (ctx) => (await api.convertVoiceNotes(workoutId, ctx.token)).converted);
      return { result: res.result, converted: res.value ?? 0 };
    },

    async deleteWorkout(workoutId: string): Promise<SyncResult> {
      const res = await runOnlineMutation((ctx) => api.deleteWorkout(workoutId, ctx.token));
      return res.result;
    },

    async updateWorkoutSets(workoutId: string, sets: WorkoutSet[]): Promise<SyncResult> {
      const res = await runOnlineMutation((ctx) => api.updateWorkoutSets(workoutId, sets, ctx.token));
      return res.result;
    },

    async toggleReaction(
      workoutId: string,
      emoji: ReactionEmoji,
    ): Promise<{ result: SyncResult; active?: boolean; emoji?: ReactionEmoji | null }> {
      const res = await runOnlineMutation((ctx) => api.toggleReaction(workoutId, emoji, ctx.token));
      return { result: res.result, active: res.value?.active, emoji: res.value?.emoji };
    },

    async addComment(workoutId: string, body: string): Promise<{ result: SyncResult; comment?: WorkoutComment }> {
      const res = await runOnlineMutation((ctx) => api.addComment(workoutId, body, ctx.token));
      return { result: res.result, comment: res.value };
    },

    async deleteComment(commentId: string): Promise<SyncResult> {
      const res = await runOnlineMutation((ctx) => api.deleteComment(commentId, ctx.token));
      return res.result;
    },

    async loadNotifications(): Promise<{ result: SyncResult; page?: NotificationsPage }> {
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn' };
      if (!isOnline()) return { result: 'offline' };
      try {
        const page = await api.listNotifications(ctx.token);
        ctx.check();
        return { result: 'done', page };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result };
      }
    },

    async markNotificationsRead(opts: {
      ids?: string[];
      all?: boolean;
    }): Promise<{ result: SyncResult; updated?: number }> {
      const res = await runOnlineMutation((ctx) => api.markNotificationsRead(opts, ctx.token));
      return { result: res.result, updated: res.value?.updated };
    },

    async loadNotificationPrefs(): Promise<{ result: SyncResult; prefs?: NotificationPrefs }> {
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn' };
      if (!isOnline()) return { result: 'offline' };
      try {
        const prefs = await api.getNotificationPrefs(ctx.token);
        ctx.check();
        return { result: 'done', prefs };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result };
      }
    },

    async saveNotificationPrefs(prefs: NotificationPrefs): Promise<{ result: SyncResult; prefs?: NotificationPrefs }> {
      const res = await runOnlineMutation((ctx) => api.updateNotificationPrefs(prefs, ctx.token));
      return { result: res.result, prefs: res.value };
    },

    async getCachedPet(): Promise<PetProfile | null> {
      const sub = getSession()?.sub;
      if (!sub) return null;
      return readJson<PetProfile | null>(`roku-pack.pet.${sub}`, null);
    },

    async loadPet(): Promise<{ result: SyncResult; pet: PetProfile | null }> {
      const cached = await this.getCachedPet();
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn', pet: cached };
      if (!isOnline()) return { result: 'offline', pet: cached };
      try {
        const pet = await api.getPet(ctx.token);
        ctx.check();
        if (pet) {
          await storage.setItem(`roku-pack.pet.${ctx.sub}`, JSON.stringify(pet));
        } else {
          await storage.removeItem(`roku-pack.pet.${ctx.sub}`);
        }
        return { result: 'done', pet };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, pet: cached };
      }
    },

    async savePet(pet: PetProfile): Promise<{ result: SyncResult; pet?: PetProfile }> {
      const sub = getSession()?.sub;
      if (sub) {
        await storage.setItem(`roku-pack.pet.${sub}`, JSON.stringify(pet));
      }
      const res = await runOnlineMutation((ctx) => api.savePet(pet, ctx.token));
      if (res.result === 'done' && res.value && sub) {
        await storage.setItem(`roku-pack.pet.${sub}`, JSON.stringify(res.value));
      }
      return { result: res.result, pet: res.value ?? (res.result === 'offline' ? pet : undefined) };
    },

    async getCachedPartnerProgress(): Promise<PartnerProgressMap> {
      const sub = getSession()?.sub;
      if (!sub) return {};
      return readJson<PartnerProgressMap>(`roku-pack.partnerProgress.${sub}`, {});
    },

    async loadPartnerProgress(): Promise<{ result: SyncResult; progress: PartnerProgressMap }> {
      const cached = await this.getCachedPartnerProgress();
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn', progress: cached };
      if (!isOnline()) return { result: 'offline', progress: cached };
      try {
        const progress = await api.getPartnerProgress(ctx.token);
        ctx.check();
        await storage.setItem(`roku-pack.partnerProgress.${ctx.sub}`, JSON.stringify(progress));
        return { result: 'done', progress };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, progress: cached };
      }
    },

    async setPartnerSkin(
      species: PetSpecies,
      skin: PartnerSkinId,
    ): Promise<{ result: SyncResult; progress?: PartnerProgressMap }> {
      const cached = await this.getCachedPartnerProgress();
      const res = await runOnlineMutation((ctx) => api.setPartnerSkin(species, skin, ctx.token));
      if (res.result === 'done' && res.value) {
        const next: PartnerProgressMap = {
          ...cached,
          [species]: {
            species: res.value.species,
            xp: res.value.xp,
            activeSkin: res.value.activeSkin,
          },
        };
        const sub = getSession()?.sub;
        if (sub) {
          await storage.setItem(`roku-pack.partnerProgress.${sub}`, JSON.stringify(next));
        }
        return { result: 'done', progress: next };
      }
      return { result: res.result };
    },

    async createMcpToken(label: string, scopes: McpScope): Promise<{ result: SyncResult; created?: CreatedMcpToken }> {
      const res = await runOnlineMutation((ctx) => api.createMcpToken(label, scopes, ctx.token));
      return { result: res.result, created: res.value };
    },

    async listMcpTokens(): Promise<{ result: SyncResult; tokens?: McpTokenRecord[] }> {
      const res = await runOnlineMutation((ctx) => api.listMcpTokens(ctx.token));
      return { result: res.result, tokens: res.value };
    },

    async revokeMcpToken(tokenId: string): Promise<SyncResult> {
      const res = await runOnlineMutation((ctx) => api.revokeMcpToken(tokenId, ctx.token));
      return res.result;
    },

    async getCachedBadgeUnlocks(): Promise<PersistedBadgeUnlocks> {
      const sub = getSession()?.sub;
      if (!sub) return { badges: {}, companions: {} };
      return readJson<PersistedBadgeUnlocks>(`roku-pack.badgeUnlocks.${sub}`, { badges: {}, companions: {} });
    },

    async loadBadgeUnlocks(): Promise<{ result: SyncResult; unlocks: PersistedBadgeUnlocks }> {
      const cached = await this.getCachedBadgeUnlocks();
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn', unlocks: cached };
      if (!isOnline()) return { result: 'offline', unlocks: cached };
      try {
        const unlocks = await api.getBadgeUnlocks(ctx.token);
        ctx.check();
        await storage.setItem(`roku-pack.badgeUnlocks.${ctx.sub}`, JSON.stringify(unlocks));
        return { result: 'done', unlocks };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, unlocks: cached };
      }
    },

    async syncBadgeUnlocks(input: {
      badges: string[];
      companions: string[];
    }): Promise<{ result: SyncResult; unlocks: PersistedBadgeUnlocks }> {
      const cached = await this.getCachedBadgeUnlocks();
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn', unlocks: cached };
      if (!isOnline()) return { result: 'offline', unlocks: cached };
      try {
        const unlocks = await api.syncBadgeUnlocks(input, ctx.token);
        ctx.check();
        await storage.setItem(`roku-pack.badgeUnlocks.${ctx.sub}`, JSON.stringify(unlocks));
        return { result: 'done', unlocks };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, unlocks: cached };
      }
    },

    async loadMyProfile(): Promise<{ result: SyncResult; profile: EditableMemberProfile; displayName?: string }> {
      const cached = await loadEditableProfile();
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn', profile: cached };
      if (!isOnline()) return { result: 'offline', profile: cached };
      try {
        const res = await api.getMemberProfile(undefined, ctx.token);
        ctx.check();
        if (res.isSelf) {
          const clean = await saveEditableProfile(
            sanitizeEditableProfile(res.profile as unknown as Record<string, unknown>),
          );
          return {
            result: 'done',
            profile: clean,
            ...(typeof res.displayName === 'string' ? { displayName: res.displayName } : {}),
          };
        }
        return { result: 'done', profile: cached };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, profile: cached };
      }
    },

    async saveMyProfile(
      profile: EditableMemberProfile,
      displayName?: string,
    ): Promise<{ result: SyncResult; profile: EditableMemberProfile; displayName?: string }> {
      const localSaved = await saveEditableProfile(profile);
      const res = await runOnlineMutation((ctx) => api.updateMyProfile(localSaved, ctx.token, displayName));
      if (res.result === 'done' && res.value) {
        const synced = await saveEditableProfile(res.value);
        return { result: 'done', profile: synced, ...(displayName !== undefined ? { displayName } : {}) };
      }
      return { result: res.result, profile: localSaved };
    },

    async loadCommunity(): Promise<{ result: SyncResult; state: CommunityState }> {
      const cached = await loadCommunityState();
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn', state: cached };
      if (!isOnline()) return { result: 'offline', state: cached };
      try {
        const remote = await api.getCommunityState(ctx.token);
        ctx.check();
        const clean = await saveCommunityState(sanitizeCommunityState(remote as unknown as Record<string, unknown>));
        return { result: 'done', state: clean };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, state: cached };
      }
    },

    async toggleFollowMember(
      targetUserId: string,
    ): Promise<{ result: SyncResult; followingIds?: string[]; followerIds?: string[] }> {
      const res = await runOnlineMutation((ctx) => api.toggleFollow(targetUserId, ctx.token));
      if (res.result === 'done' && res.value) {
        const cached = await loadCommunityState();
        await saveCommunityState({
          ...cached,
          followingIds: res.value.followingIds,
          followerIds: res.value.followerIds,
        });
        return { result: 'done', followingIds: res.value.followingIds, followerIds: res.value.followerIds };
      }
      return { result: res.result };
    },

    async setGroupSessionRsvp(sessionId: string, status: RsvpStatus): Promise<{ result: SyncResult }> {
      const res = await runOnlineMutation((ctx) => api.setSessionRsvp(sessionId, status, ctx.token));
      return { result: res.result };
    },

    async loadCommunities(): Promise<{ result: SyncResult; state: CommunitiesState; viewerId?: string }> {
      const cached = await loadCommunitiesState();
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn', state: cached };
      if (!isOnline()) return { result: 'offline', state: cached };
      try {
        const remote = await api.getCommunitiesState(ctx.token);
        ctx.check();
        const clean = await saveCommunitiesState(
          sanitizeCommunitiesState(remote as unknown as Record<string, unknown>),
        );
        return { result: 'done', state: clean, viewerId: remote.viewerId };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, state: cached };
      }
    },

    async createCommunity(input: {
      name: string;
      description?: string;
      visibility?: CommunityVisibility;
      invitedIds?: string[];
    }): Promise<{ result: SyncResult; community?: Community }> {
      const res = await runOnlineMutation((ctx) => api.createCommunity(input, ctx.token));
      return { result: res.result, community: res.value };
    },

    async joinCommunity(communityId: string): Promise<{ result: SyncResult; community?: Community }> {
      const res = await runOnlineMutation((ctx) => api.joinCommunity(communityId, ctx.token));
      return { result: res.result, community: res.value };
    },

    async leaveCommunity(communityId: string): Promise<{ result: SyncResult; community?: Community }> {
      const res = await runOnlineMutation((ctx) => api.leaveCommunity(communityId, ctx.token));
      return { result: res.result, community: res.value };
    },

    async createCommunityEvent(input: {
      communityId: string;
      title: string;
      description?: string;
      date: string;
      time: string;
      location?: string;
      visibility: CommunityVisibility;
      invitedIds?: string[];
    }): Promise<{ result: SyncResult; event?: CommunityEvent }> {
      const res = await runOnlineMutation((ctx) => api.createCommunityEvent(input, ctx.token));
      return { result: res.result, event: res.value };
    },

    async rsvpCommunityEvent(
      eventId: string,
      status: CommunityEventRsvp,
    ): Promise<{ result: SyncResult; event?: CommunityEvent }> {
      const res = await runOnlineMutation((ctx) => api.rsvpCommunityEvent(eventId, status, ctx.token));
      return { result: res.result, event: res.value };
    },

    async rsvpOpenCommunityEvent(eventId: string, status: CommunityEventRsvp): Promise<{ result: SyncResult }> {
      const res = await runOnlineMutation((ctx) => api.rsvpCommunityEvent(eventId, status, ctx.token));
      return { result: res.result };
    },

    async getPushSubscriptionStatus(): Promise<{ result: SyncResult; status: PushSubscriptionStatus }> {
      const empty: PushSubscriptionStatus = { subscribed: false, count: 0, endpoints: [] };
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn', status: empty };
      if (!isOnline()) return { result: 'offline', status: empty };
      try {
        const status = await api.getPushSubscriptionStatus(ctx.token);
        ctx.check();
        return { result: 'done', status };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, status: empty };
      }
    },

    async savePushSubscription(
      input: PushSubscriptionInput,
    ): Promise<{ result: SyncResult; subscribed: boolean; count: number }> {
      const res = await runOnlineMutation((ctx) => api.savePushSubscription(input, ctx.token));
      if (res.result !== 'done' || !res.value) return { result: res.result, subscribed: false, count: 0 };
      return { result: 'done', subscribed: res.value.subscribed, count: res.value.count };
    },

    async removePushSubscription(
      endpoint?: string,
    ): Promise<{ result: SyncResult; subscribed: boolean; count: number }> {
      const res = await runOnlineMutation((ctx) => api.removePushSubscription(endpoint, ctx.token));
      if (res.result !== 'done' || !res.value) return { result: res.result, subscribed: false, count: 0 };
      return { result: 'done', subscribed: res.value.subscribed, count: res.value.count };
    },

    async getCachedTrainingPlans(): Promise<TrainingPlan[]> {
      const sub = getSession()?.sub;
      if (!sub) return [];
      return readJson<TrainingPlan[]>(trainingPlansKey(sub), []);
    },

    async loadTrainingPlans(): Promise<{ result: SyncResult; plans: TrainingPlan[] }> {
      const cached = await this.getCachedTrainingPlans();
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn', plans: cached };
      if (!isOnline()) return { result: 'offline', plans: cached };
      try {
        const plans = await api.listTrainingPlans(ctx.token);
        ctx.check();
        await storage.setItem(trainingPlansKey(ctx.sub), JSON.stringify(plans));
        return { result: 'done', plans };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, plans: cached };
      }
    },

    async createTrainingPlan(input: CreateTrainingPlanInput): Promise<{ result: SyncResult; plan?: TrainingPlan }> {
      const res = await runOnlineMutation((ctx) => api.createTrainingPlan(input, ctx.token));
      if (res.result === 'done' && res.value) {
        const sub = getSession()?.sub;
        if (sub) {
          const cached = await readJson<TrainingPlan[]>(trainingPlansKey(sub), []);
          await storage.setItem(
            trainingPlansKey(sub),
            JSON.stringify([res.value, ...cached.filter((p) => p.id !== res.value!.id)]),
          );
        }
        return { result: 'done', plan: res.value };
      }
      return { result: res.result };
    },

    async updateTrainingPlan(input: UpdateTrainingPlanInput): Promise<{ result: SyncResult; plan?: TrainingPlan }> {
      const res = await runOnlineMutation((ctx) => api.updateTrainingPlan(input, ctx.token));
      if (res.result === 'done' && res.value) {
        const sub = getSession()?.sub;
        if (sub) {
          const cached = await readJson<TrainingPlan[]>(trainingPlansKey(sub), []);
          await storage.setItem(
            trainingPlansKey(sub),
            JSON.stringify([res.value, ...cached.filter((p) => p.id !== res.value!.id)]),
          );
        }
        return { result: 'done', plan: res.value };
      }
      return { result: res.result };
    },

    async deleteTrainingPlan(planId: string): Promise<SyncResult> {
      const res = await runOnlineMutation((ctx) => api.deleteTrainingPlan(planId, ctx.token));
      if (res.result === 'done') {
        const sub = getSession()?.sub;
        if (sub) {
          const cached = await readJson<TrainingPlan[]>(trainingPlansKey(sub), []);
          await storage.setItem(trainingPlansKey(sub), JSON.stringify(cached.filter((p) => p.id !== planId)));
        }
      }
      return res.result;
    },
  };
}

export type Services = ReturnType<typeof createServices>;

const API_URL = process.env.EXPO_PUBLIC_ROKU_API_URL ?? '';

export const services = createServices(createApiClient({ url: API_URL, getIdToken }));

export { ApiError, AuthError, NotMemberError };
