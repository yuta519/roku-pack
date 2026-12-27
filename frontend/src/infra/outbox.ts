import {
  type ApiClient,
  type Exercise,
  isPermanentRejection,
  type Workout,
  type WorkoutCard,
} from '@/infra/api-client';

export type KeyValueStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

// What waits to be sent: an exercise added on the phone, or a finished Workout (with its exercises' names
// and categories, to show it while it waits).
export type OutboxItem =
  | { kind: 'exercise'; id: string; exercise: Exercise }
  | {
      kind: 'workout';
      id: string;
      workout: Workout;
      exercises: Record<string, { name: string; name_ja?: string; category: string }>;
    };

// In "Couldn't save"; reason says why when it is not the item's own data.
export type FailedItem = OutboxItem & { reason?: string };

export const EXERCISE_REFUSED_REASON = 'An exercise in this workout could not be added';

// One drain belongs to one account: its token snapshot, and whether it is still the signed-in account.
export type SendSession = { idToken: string; isCurrent(): boolean };

export type Outbox = {
  add(item: OutboxItem): Promise<void>;
  list(): Promise<OutboxItem[]>;
  send(session: SendSession): Promise<void>;
  // Items the script refused for good, shown on Log as "Couldn't save".
  listFailed(): Promise<FailedItem[]>;
  removeFailed(id: string): Promise<void>;
  // Exercise ids made on the phone → the script's canonical ids, where they differ.
  aliases(): Promise<Record<string, string>>;
};

// Items are stored on the phone first, then sent in order, so an exercise goes before the Workout that uses
// it. The script skips a Workout id it already has from the same member and returns the existing exercise for
// a known id or name, so a retry never doubles anything.
export function createOutbox(
  storage: KeyValueStorage,
  storageKey: string,
  api: Pick<ApiClient, 'addExercise' | 'saveWorkout'>,
): Outbox {
  const failedKey = `${storageKey}.failed`;
  const aliasesKey = `${storageKey}.exerciseIds`;
  // Exercise ids the script refused for good. Kept, so a Workout using one is never saved under another exercise.
  const refusedKey = `${storageKey}.refusedExercises`;

  // Runs storage changes one at a time so an add and a removal never overwrite each other.
  let lastChange: Promise<unknown> = Promise.resolve();
  function oneAtATime<T>(change: () => Promise<T>): Promise<T> {
    const run = lastChange.then(change);
    lastChange = run.catch(() => {});
    return run;
  }

  async function read<T>(key: string, empty: T): Promise<T> {
    const raw = await storage.getItem(key);
    return raw ? JSON.parse(raw) : empty;
  }
  const readItems = (key = storageKey) => read<OutboxItem[]>(key, []);
  const write = (key: string, value: unknown) => storage.setItem(key, JSON.stringify(value));
  // A change made for a drain: written only if its session is still current after the read.
  const changeFor = <T>(session: SendSession, key: string, next: (current: T) => unknown, empty: T) =>
    oneAtATime(async () => {
      const current = await read<T>(key, empty);
      if (session.isCurrent()) await write(key, next(current));
    });

  // Sends one item. False if the session changed before the call, so the drain stops.
  async function sendOne(item: OutboxItem, session: SendSession): Promise<boolean> {
    if (item.kind === 'exercise') {
      if (!session.isCurrent()) return false;
      const canonical = await api.addExercise(item.exercise, session.idToken);
      if (canonical.id !== item.id)
        await changeFor(
          session,
          aliasesKey,
          (aliases: Record<string, string>) => ({ ...aliases, [item.id]: canonical.id }),
          {},
        );
      return true;
    }
    const aliases = await oneAtATime(() => read<Record<string, string>>(aliasesKey, {}));
    const refused = await oneAtATime(() => read<string[]>(refusedKey, []));
    if (!session.isCurrent()) return false;
    if (item.workout.sets.some((s) => refused.includes(s.exercise_id))) {
      // Not sent: its sets would land on another exercise, or be refused.
      await changeFor(
        session,
        failedKey,
        (failed: FailedItem[]) => [...failed, { ...item, reason: EXERCISE_REFUSED_REASON }],
        [] as FailedItem[],
      );
      return true;
    }
    const sets = item.workout.sets.map((s) => ({ ...s, exercise_id: aliases[s.exercise_id] ?? s.exercise_id }));
    await api.saveWorkout({ ...item.workout, sets }, session.idToken);
    return true;
  }

  async function sendAll(session: SendSession) {
    // The session is checked before every call and after every await: if another account signed in (or this
    // one signed in again), the drain stops, and nothing more is sent, written or removed. An item sent but not
    // yet removed is safe to send again.
    let items = await oneAtATime(() => readItems());
    // Loop again for items added while sending. Stops at a failure that may pass later; the rest stay.
    while (items.length > 0) {
      for (const item of items) {
        if (!session.isCurrent()) return;
        try {
          if (!(await sendOne(item, session))) return;
        } catch (error) {
          if (!isPermanentRejection(error)) throw error;
          // Refused for good: out of the queue, so later items are not blocked, and kept for the user.
          if (item.kind === 'exercise')
            await changeFor(session, refusedKey, (ids: string[]) => [...ids, item.id], [] as string[]);
          await changeFor(session, failedKey, (failed: FailedItem[]) => [...failed, item], [] as FailedItem[]);
        }
        if (!session.isCurrent()) return;
        await changeFor(
          session,
          storageKey,
          (queued: OutboxItem[]) => queued.filter((i) => i.id !== item.id),
          [] as OutboxItem[],
        );
      }
      items = await oneAtATime(() => readItems());
    }
  }

  let sending: Promise<void> | null = null;

  return {
    add: (item) =>
      oneAtATime(async () => write(storageKey, [...(await readItems()).filter((i) => i.id !== item.id), item])),
    list: () => oneAtATime(() => readItems()),
    send(session) {
      sending ??= sendAll(session).finally(() => {
        sending = null;
      });
      return sending;
    },
    listFailed: () => oneAtATime(() => readItems(failedKey)),
    removeFailed: (id) =>
      oneAtATime(async () =>
        write(
          failedKey,
          (await readItems(failedKey)).filter((i) => i.id !== id),
        ),
      ),
    aliases: () => oneAtATime(() => read(aliasesKey, {})),
  };
}

// A finished Workout still waiting to be sent, mapped to the WorkoutCard shape History displays.
export function cardFromQueued(item: Extract<OutboxItem, { kind: 'workout' }>): WorkoutCard {
  const { workout, exercises } = item;
  return {
    ...workout,
    sets: workout.sets.map((s) => ({
      ...s,
      exercise: exercises[s.exercise_id]?.name ?? 'Exercise',
      exercise_ja: exercises[s.exercise_id]?.name_ja,
      category: exercises[s.exercise_id]?.category ?? 'other',
    })),
  };
}
