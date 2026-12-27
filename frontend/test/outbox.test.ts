import { ApiError, type Exercise, type Workout } from '@/infra/api-client';
import { createOutbox, type KeyValueStorage, type OutboxItem } from '@/infra/outbox';

function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => {
      data.set(key, value);
    },
  };
}

const workout = (n: number, exerciseId = 'bench'): Workout => ({
  id: `id-${n}`,
  date: '2026-12-15',
  started_at: '2026-12-15T13:00:00-05:00',
  finished_at: '2026-12-15T14:00:00-05:00',
  sets: [{ exercise_id: exerciseId, position: 1, reps: 10, weight_kg: 60 }],
  voice_notes: [],
});
const entry = (n: number, exerciseId = 'bench'): OutboxItem => ({
  kind: 'workout',
  id: `id-${n}`,
  workout: workout(n, exerciseId),
  exercises: { [exerciseId]: { name: 'Bench press', category: 'chest' } },
});
const exerciseItem = (id: string, name = 'Row'): OutboxItem => ({
  kind: 'exercise',
  id,
  exercise: { id, category: 'back', name },
});

// A fake script: records what was sent and the token each was sent with; can fail on demand.
function fakeApi() {
  const api = {
    saved: [] as string[],
    tokens: [] as string[],
    sentWorkouts: [] as Workout[],
    failAfter: Infinity,
    error: () => new TypeError('Failed to fetch') as Error,
    // Items the script refuses for good (bad data or someone else's id).
    refuse: new Map<string, string>(),
    // Exercises the script already has under another id (same name in the category).
    canonical: new Map<string, Exercise>(),
    onSave: () => {},
    record(id: string, idToken: string) {
      if (api.saved.length >= api.failAfter) throw api.error();
      const refusal = api.refuse.get(id);
      if (refusal) throw new ApiError(refusal);
      api.saved.push(id);
      api.tokens.push(idToken);
      api.onSave();
    },
    async saveWorkout(w: Workout, idToken: string) {
      api.record(w.id, idToken);
      api.sentWorkouts.push(w);
    },
    async addExercise(e: Exercise, idToken: string) {
      api.record(e.id, idToken);
      return api.canonical.get(e.id) ?? e;
    },
  };
  return api;
}

// One account's drain: its token, and whether it is still the signed-in account.
const session = (idToken = 'token-a', isCurrent = () => true) => ({ idToken, isCurrent });

function setup() {
  const storage = memoryStorage();
  const api = fakeApi();
  const outbox = createOutbox(storage, 'roku-pack.outbox.user-1', api);
  return { storage, api, outbox };
}

test('sends Workouts in order and empties the outbox', async () => {
  const { api, outbox } = setup();
  await outbox.add(entry(1));
  await outbox.add(entry(2));
  await outbox.add(entry(3));

  await outbox.send(session());

  expect(api.saved).toEqual(['id-1', 'id-2', 'id-3']);
  expect(await outbox.list()).toEqual([]);
});

test('keeps unsent entries on failure, and a retry sends them in order', async () => {
  const { api, outbox } = setup();
  await outbox.add(entry(1));
  await outbox.add(entry(2));
  await outbox.add(entry(3));
  api.failAfter = 1;

  await expect(outbox.send(session())).rejects.toThrow('Failed to fetch');
  expect((await outbox.list()).map((e) => e.id)).toEqual(['id-2', 'id-3']);

  api.failAfter = Infinity;
  await outbox.send(session());
  expect(api.saved).toEqual(['id-1', 'id-2', 'id-3']);
});

test.each(['bad_request', 'conflict'])(
  'an entry refused for good (%s) moves to "Couldn\'t save" and does not block later entries',
  async (code) => {
    const { api, outbox } = setup();
    await outbox.add(entry(1));
    await outbox.add(entry(2));
    api.refuse.set('id-1', code);

    await outbox.send(session());

    expect(api.saved).toEqual(['id-2']);
    expect(await outbox.list()).toEqual([]);
    expect((await outbox.listFailed()).map((e) => e.id)).toEqual(['id-1']);
  },
);

test('a failure that may pass later (server error, offline) keeps the entry in the queue', async () => {
  const { api, outbox } = setup();
  await outbox.add(entry(1));
  api.failAfter = 0;
  api.error = () => new ApiError('server_error');

  await expect(outbox.send(session())).rejects.toMatchObject({ code: 'server_error' });
  expect(await outbox.list()).toHaveLength(1);
  expect(await outbox.listFailed()).toEqual([]);
});

test('a "Couldn\'t save" entry can be removed', async () => {
  const { api, outbox } = setup();
  await outbox.add(entry(1));
  api.refuse.set('id-1', 'bad_request');
  await outbox.send(session());

  await outbox.removeFailed('id-1');

  expect(await outbox.listFailed()).toEqual([]);
});

test("every entry of a drain is sent with that drain's token", async () => {
  const { api, outbox } = setup();
  await outbox.add(entry(1));
  await outbox.add(entry(2));

  await outbox.send(session('token-of-a'));

  expect(api.tokens).toEqual(['token-of-a', 'token-of-a']);
});

test('a drain stops as soon as the signed-in account changes; the rest stay in its own queue', async () => {
  const { api, outbox } = setup();
  await outbox.add(entry(1));
  await outbox.add(entry(2));
  await outbox.add(entry(3));
  let signedIn = 'a';
  // The user switches to account B while the first entry is being sent.
  api.onSave = () => (signedIn = 'b');

  await outbox.send(session('token-of-a', () => signedIn === 'a'));

  expect(api.saved).toEqual(['id-1']);
  expect(api.tokens).toEqual(['token-of-a']);
  // Not even the sent entry is removed after the change; sending it again later is safe (the script skips it).
  expect((await outbox.list()).map((e) => e.id)).toEqual(['id-1', 'id-2', 'id-3']);
});

test('sends an entry added during a send, and two sends at once save each entry once', async () => {
  const { api, outbox } = setup();
  await outbox.add(entry(1));

  const first = outbox.send(session());
  const added = outbox.add(entry(2));
  const second = outbox.send(session());
  await Promise.all([first, added, second]);

  expect(api.saved).toEqual(['id-1', 'id-2']);
  expect(await outbox.list()).toEqual([]);
});

test('makes no calls when the outbox is empty', async () => {
  const { api, outbox } = setup();

  await outbox.send(session());

  expect(api.saved).toEqual([]);
});

test('each outbox keeps its entries under its own key', async () => {
  const storage = memoryStorage();
  const one = createOutbox(storage, 'roku-pack.outbox.user-1', fakeApi());
  const two = createOutbox(storage, 'roku-pack.outbox.user-2', fakeApi());

  await one.add(entry(1));

  expect(await two.list()).toEqual([]);
  expect([...storage.data.keys()]).toEqual(['roku-pack.outbox.user-1']);
});

describe('new exercises', () => {
  test('an exercise is sent before the Workout that uses it', async () => {
    const { api, outbox } = setup();
    await outbox.add(exerciseItem('local-row'));
    await outbox.add(entry(1, 'local-row'));

    await outbox.send(session());

    expect(api.saved).toEqual(['local-row', 'id-1']);
    expect(api.sentWorkouts[0].sets[0].exercise_id).toBe('local-row');
    expect(await outbox.aliases()).toEqual({});
  });

  test('when the script answers with an existing exercise, the Workout is sent with its id, and the pair is kept', async () => {
    const { api, outbox } = setup();
    api.canonical.set('local-row', { id: 'row', category: 'back', name: 'Row' });
    await outbox.add(exerciseItem('local-row'));
    await outbox.add(entry(1, 'local-row'));

    await outbox.send(session());

    expect(api.sentWorkouts[0].sets[0].exercise_id).toBe('row');
    expect(await outbox.aliases()).toEqual({ 'local-row': 'row' });
  });

  test('a Workout finished after its exercise was already sent still gets the canonical id', async () => {
    const { api, outbox } = setup();
    api.canonical.set('local-row', { id: 'row', category: 'back', name: 'Row' });
    await outbox.add(exerciseItem('local-row'));
    await outbox.send(session());

    await outbox.add(entry(2, 'local-row'));
    await outbox.send(session());

    expect(api.sentWorkouts[0].sets[0].exercise_id).toBe('row');
  });
});

test('adding an item with an id already waiting replaces it, so a repeated Finish queues it once', async () => {
  const { outbox } = setup();
  await outbox.add(entry(1));
  await outbox.add(entry(1));

  expect(await outbox.list()).toHaveLength(1);
});

describe('the session is checked before every call and every write', () => {
  test('a switch while the exercise ids are read sends no Workout and removes nothing', async () => {
    const { api, outbox, storage } = setup();
    await outbox.add(entry(1));
    let signedIn = 'a';
    const getItem = storage.getItem;
    storage.getItem = async (key) => {
      if (key.endsWith('.exerciseIds')) signedIn = 'b';
      return getItem(key);
    };

    await outbox.send(session('token-of-a', () => signedIn === 'a'));

    expect(api.saved).toEqual([]);
    expect(await outbox.list()).toHaveLength(1);
  });

  test('a switch during addExercise records no id pair for the old session; the next drain does', async () => {
    const { api, outbox } = setup();
    api.canonical.set('local-row', { id: 'row', category: 'back', name: 'Row' });
    await outbox.add(exerciseItem('local-row'));
    let signedIn = 'a';
    api.onSave = () => (signedIn = 'b');

    await outbox.send(session('token-of-a', () => signedIn === 'a'));
    expect(await outbox.aliases()).toEqual({});
    expect(await outbox.list()).toHaveLength(1);

    api.onSave = () => {};
    await outbox.send(session());
    expect(await outbox.aliases()).toEqual({ 'local-row': 'row' });
  });

  test('a switch just before an item is moved to "Couldn\'t save" leaves it in the queue', async () => {
    const { api, outbox, storage } = setup();
    await outbox.add(entry(1));
    api.refuse.set('id-1', 'bad_request');
    let signedIn = 'a';
    const getItem = storage.getItem;
    storage.getItem = async (key) => {
      if (key.endsWith('.failed')) signedIn = 'b';
      return getItem(key);
    };

    await outbox.send(session('token-of-a', () => signedIn === 'a'));

    expect(await outbox.listFailed()).toEqual([]);
    expect(await outbox.list()).toHaveLength(1);
  });
});

describe('an exercise refused for good', () => {
  test('its Workouts are not sent: they move to "Couldn\'t save" with the reason, now and later', async () => {
    const { api, outbox } = setup();
    api.refuse.set('local-row', 'conflict');
    await outbox.add(exerciseItem('local-row'));
    await outbox.add(entry(1, 'local-row'));
    await outbox.add(entry(2));

    await outbox.send(session());

    expect(api.saved).toEqual(['id-2']);
    expect(await outbox.list()).toEqual([]);
    const failed = await outbox.listFailed();
    expect(failed.map((i) => [i.id, i.reason])).toEqual([
      ['local-row', undefined],
      ['id-1', 'An exercise in this workout could not be added'],
    ]);

    // A Workout finished later with the same exercise is held back too.
    await outbox.add(entry(3, 'local-row'));
    await outbox.send(session());
    expect(api.saved).toEqual(['id-2']);
    expect((await outbox.listFailed()).map((i) => i.id)).toEqual(['local-row', 'id-1', 'id-3']);
  });
});
