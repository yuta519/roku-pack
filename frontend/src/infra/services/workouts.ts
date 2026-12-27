import { randomUUID } from 'expo-crypto';
import type { Category } from '@/domain/categories';
import {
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
import type { VisibleProfileSnapshot } from '@/domain/editable-profile';
import { findSameName, mergeCatalog, normaliseName } from '@/domain/exercises';
import { WORKOUT_LIMITS } from '@/domain/limits';
import type { CreateTrainingPlanInput, TrainingPlan, UpdateTrainingPlanInput } from '@/domain/training-plans';
import type { ApiClient, Exercise, FeedItem, History, WorkoutCard, WorkoutSet } from '@/infra/api-client';
import { getSession } from '@/infra/auth';
import { isOnline } from '@/infra/connectivity';
import { cardFromQueued, type FailedItem, type OutboxItem } from '@/infra/outbox';
import { capture, captureFresh, type ServiceCore, type StoredWorkout, type SyncResult } from '@/infra/services/core';

const waitingExercises = (items: OutboxItem[]) => items.flatMap((i) => (i.kind === 'exercise' ? [i.exercise] : []));

export function createWorkoutServices(api: ApiClient, core: ServiceCore) {
  const {
    storage,
    historyBySub,
    deniedSubs,
    oneAtATimeFor,
    feedKey,
    historyKey,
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
  } = core;

  async function isMarkedNotMember(sub = getSession()?.sub): Promise<boolean> {
    return !!sub && isMarked(sub);
  }

  // The feed's first page (or the saved copy offline). Throws AccountChangedError if the session changed.
  async function loadFeed(): Promise<{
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
  }

  async function getCachedTrainingPlans(): Promise<TrainingPlan[]> {
    const sub = getSession()?.sub;
    if (!sub) return [];
    return readJson<TrainingPlan[]>(trainingPlansKey(sub), []);
  }

  return {
    checkMembership: () => checkMembership(),
    recheckMembership,
    isMarkedNotMember,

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

    loadFeed,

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
      if (options.recheck && (await isMarkedNotMember())) await recheckMembership();
      return loadFeed();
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

    getCachedTrainingPlans,

    async loadTrainingPlans(): Promise<{ result: SyncResult; plans: TrainingPlan[] }> {
      const cached = await getCachedTrainingPlans();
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
        const saved = res.value;
        const sub = getSession()?.sub;
        if (sub) {
          const cached = await readJson<TrainingPlan[]>(trainingPlansKey(sub), []);
          await storage.setItem(
            trainingPlansKey(sub),
            JSON.stringify([saved, ...cached.filter((p) => p.id !== saved.id)]),
          );
        }
        return { result: 'done', plan: saved };
      }
      return { result: res.result };
    },

    async updateTrainingPlan(input: UpdateTrainingPlanInput): Promise<{ result: SyncResult; plan?: TrainingPlan }> {
      const res = await runOnlineMutation((ctx) => api.updateTrainingPlan(input, ctx.token));
      if (res.result === 'done' && res.value) {
        const saved = res.value;
        const sub = getSession()?.sub;
        if (sub) {
          const cached = await readJson<TrainingPlan[]>(trainingPlansKey(sub), []);
          await storage.setItem(
            trainingPlansKey(sub),
            JSON.stringify([saved, ...cached.filter((p) => p.id !== saved.id)]),
          );
        }
        return { result: 'done', plan: saved };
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
