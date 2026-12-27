import { randomUUID } from 'node:crypto';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { createApiClient } from '@/infra/api-client';
import { isOnline } from '@/infra/connectivity';
import type { OutboxItem } from '@/infra/outbox';
import { AccountChangedError, createServices } from '@/infra/services';
import {
  createFakeCache,
  createFakeDb,
  createFakeLock,
  createFakeTokenInfo,
  type FakeCell,
  fakeSha256Hex,
} from '../../backend/test/helpers/fake-backend';
import { loadBackend } from '../../backend/test/helpers/load-backend';

const backendCode = loadBackend() as {
  handleRequest(body: unknown, deps: unknown): Record<string, unknown>;
  TABS: Record<string, string[]>;
};

// A fake session the tests can switch at any moment: who is signed in, their token, a generation.
const session = {
  current: null as null | { sub: string; email: string; token: string | null; generation: number },
  generation: 0,
  signIn(sub: string, token: string | null) {
    session.generation += 1;
    session.current = { sub, email: `${sub}@example.com`, token, generation: session.generation };
  },
  cleared: [] as string[],
  renew: null as null | (() => Promise<string>),
  invalidations: 0,
};
jest.mock('@/infra/auth', () => ({
  getSession: () => session.current && { ...session.current },
  getIdToken: () => session.current?.token ?? null,
  getSignedInUser: () => session.current,
  clearIdTokenIf: (token: string) => {
    session.cleared.push(token);
    if (session.current?.token === token) session.current.token = null;
  },
  renewSignIn: () => (session.renew ? session.renew() : Promise.reject(new Error('refused'))),
  invalidateSession: () => {
    session.invalidations += 1;
    session.generation += 1;
    if (session.current) session.current.generation = session.generation;
  },
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/infra/connectivity', () => ({ isOnline: jest.fn() }));

const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const NOW = Date.parse('2026-12-15T20:00:00Z');
const A = 'user-a';
const B = 'user-b';
const USER_A = { sub: A, email: `${A}@example.com`, name: 'User A' };
const makeIdToken = (user = USER_A) => {
  const payload = {
    ...user,
    aud: CLIENT_ID,
    iss: 'https://accounts.google.com',
    email_verified: true,
    exp: Math.floor(NOW / 1000) + 3600,
  };
  return ['header', Buffer.from(JSON.stringify(payload)).toString('base64url'), 'signature'].join('.');
};
// The test backend knows one member: Account A. "Account B" is someone else signed in on the phone.
const TOKEN_A = makeIdToken(USER_A);
const TOKEN_B = 'b'.repeat(40);
const ID = { n1: '00000000-0000-4000-8000-000000000001', n2: '00000000-0000-4000-8000-000000000002' };
const SQUAT = { exercise_id: 'd3e0a7c2-6f1b-4c8e-9a52-1b7f3e9d0006', exercise: 'Squat', category: 'legs' };
const USER_A_ROW: FakeCell[] = ['00000000-0000-4000-8000-000000009003', USER_A.email, USER_A.name, '', '2026-12-01'];
const FRIEND_ROW: FakeCell[] = [
  '00000000-0000-4000-8000-000000009001',
  'friend@example.com',
  'Friend',
  'sub-friend',
  '2026-12-01',
];
const SEED_WORKOUT_ID = '00000000-0000-4000-8000-000000009050';
const SEED_SET_ID = '00000000-0000-4000-8000-000000009051';

function createTestBackend() {
  const db = createFakeDb({
    members: [backendCode.TABS.members, USER_A_ROW, FRIEND_ROW],
    exercises: [
      backendCode.TABS.exercises,
      [SQUAT.exercise_id, SQUAT.category, SQUAT.exercise, USER_A_ROW[0], '2026-12-01T00:00:00.000Z', 'スクワット'],
    ],
    workouts: [
      backendCode.TABS.workouts,
      [SEED_WORKOUT_ID, FRIEND_ROW[0], '2026-12-15T12:00:00-05:00', '2026-12-15T12:45:00-05:00', '2026-12-15'],
    ],
    sets: [backendCode.TABS.sets, [SEED_SET_ID, SEED_WORKOUT_ID, SQUAT.exercise_id, 1, 8, 80]],
    voice_notes: [backendCode.TABS.voice_notes],
  });
  const tokenInfo = createFakeTokenInfo({
    [TOKEN_A]: {
      ...USER_A,
      aud: CLIENT_ID,
      iss: 'https://accounts.google.com',
      email_verified: 'true',
      exp: String(Math.floor(NOW / 1000) + 3600),
    },
  });
  const deps = {
    clientId: CLIENT_ID,
    nowMs: () => NOW,
    newId: () => randomUUID(),
    fetchTokenInfo: (token: string) => tokenInfo.fetchTokenInfo(token),
    sha256Hex: fakeSha256Hex,
    decodeBase64Url: (text: string) => Buffer.from(text, 'base64url').toString('utf8'),
    flush: () => db.flush(),
    cache: createFakeCache(),
    lock: createFakeLock(),
    db,
  };
  let shouldFailNextSend = false;
  const reply = (result: unknown) => ({ ok: true, status: 200, json: async () => result });
  return {
    fetch: (async (_url: string, init: { body: string }) => {
      if (!isOnline()) throw new TypeError('Failed to fetch');
      const body = JSON.parse(init.body);
      if (shouldFailNextSend && (body.action === 'saveWorkout' || body.action === 'addExercise')) {
        shouldFailNextSend = false;
        return reply({ ok: false, error: 'server_error' });
      }
      return reply(backendCode.handleRequest(body, deps));
    }) as unknown as typeof fetch,
    failNextSend() {
      shouldFailNextSend = true;
    },
    setMember(member: boolean) {
      const others = db.tabs.members.filter((row) => row[1] !== USER_A.email);
      db.tabs = { ...db.tabs, members: member ? [...others, USER_A_ROW] : others };
    },
  };
}
// A finished Workout waiting in the outbox.
const note = (id: string, text = 'squat 80 5x5'): OutboxItem => ({
  kind: 'workout',
  id,
  workout: {
    id,
    date: '2026-12-15',
    started_at: '2026-12-15T13:00:00-05:00',
    finished_at: '2026-12-15T14:00:00-05:00',
    sets: [{ exercise_id: SQUAT.exercise_id, position: 1, reps: 5, weight_kg: 80 }],
    voice_notes: [{ text, created_at: '2026-12-15T13:30:00-05:00' }],
  },
  exercises: { [SQUAT.exercise_id]: { name: 'Squat', category: 'legs' } },
});

// Services on the test backend (the real script rules). `during.request` runs inside the next request,
// `during.read` inside the next storage read: e.g. to switch accounts while it is in flight.
function setup(options: { url?: string } = {}) {
  const backend = createTestBackend();
  const during = {
    request: null as null | (() => void),
    read: null as null | (() => void),
    // Holds the next storage write (or removal) until released.
    holdWrite: null as null | Promise<void>,
    onWrite: null as null | ((key: string) => void),
  };
  const requests: { action: string; idToken: string }[] = [];
  const fetchFn = (async (url: string, init: { body: string }) => {
    requests.push(JSON.parse(init.body));
    const run = during.request;
    during.request = null;
    const answer = await backend.fetch(url, init as never);
    run?.();
    return answer;
  }) as unknown as typeof fetch;
  const storage = {
    getItem: async (key: string) => {
      const value = await AsyncStorage.getItem(key);
      const run = during.read;
      during.read = null;
      run?.();
      return value;
    },
    setItem: async (key: string, value: string) => {
      const hold = during.holdWrite;
      during.holdWrite = null;
      during.onWrite?.(key);
      if (hold) await hold;
      return AsyncStorage.setItem(key, value);
    },
    removeItem: async (key: string) => {
      const hold = during.holdWrite;
      during.holdWrite = null;
      during.onWrite?.(key);
      if (hold) await hold;
      return AsyncStorage.removeItem(key);
    },
  };
  const api = createApiClient({
    url: options.url ?? 'https://script.google.com/macros/s/test/exec',
    getIdToken: () => session.current?.token ?? null,
    fetchFn,
  });
  // A new services on the same storage, as after the app restarts (nothing held in memory).
  const restart = () => createServices(api, storage);
  return { backend, during, requests, restart, services: createServices(api, storage) };
}

beforeEach(async () => {
  // The backend clock is fixed at NOW; the phone clock must agree, or a Workout
  // started "today" is finished in the backend's future and refused.
  jest.useFakeTimers({
    now: NOW,
    doNotFake: [
      'setTimeout',
      'clearTimeout',
      'setInterval',
      'clearInterval',
      'setImmediate',
      'clearImmediate',
      'queueMicrotask',
      'nextTick',
    ],
  });
  await AsyncStorage.clear();
  session.signIn(A, TOKEN_A);
  session.cleared = [];
  session.invalidations = 0;
  jest.mocked(isOnline).mockReturnValue(true);
});

afterEach(() => jest.useRealTimers());

describe('syncOutbox', () => {
  test('is done, with nothing to send, when nothing is waiting', async () => {
    expect(await setup().services.syncOutbox()).toBe('done');
  });

  test("sends the signed-in account's waiting entries with its token", async () => {
    const { services, requests } = setup();
    await services.outboxFor(A).add(note(ID.n1));

    expect(await services.syncOutbox()).toBe('done');
    expect(await services.outboxFor(A).list()).toEqual([]);
    expect(requests.map((r) => [r.action, r.idToken])).toEqual([['saveWorkout', TOKEN_A]]);
  });

  test('waits when offline, and needs sign-in with no token or no account', async () => {
    const { services } = setup();
    await services.outboxFor(A).add(note(ID.n1));

    jest.mocked(isOnline).mockReturnValue(false);
    expect(await services.syncOutbox()).toBe('offline');

    jest.mocked(isOnline).mockReturnValue(true);
    session.current!.token = null;
    expect(await services.syncOutbox()).toBe('needsSignIn');

    session.current = null;
    expect(await services.syncOutbox()).toBe('needsSignIn');
  });

  test('a failed send while online is failed; not set up is notConfigured', async () => {
    const t = setup();
    await t.services.outboxFor(A).add(note(ID.n1));
    t.backend.failNextSend();
    expect(await t.services.syncOutbox()).toBe('failed');

    const unconfigured = setup({ url: '' });
    await unconfigured.services.outboxFor(A).add(note(ID.n2));
    expect(await unconfigured.services.syncOutbox()).toBe('notConfigured');
  });

  test(`an entry the script refuses for good is listed under "Couldn't save", and can be removed`, async () => {
    const { services } = setup();
    await services.outboxFor(A).add(note(ID.n1, 'x'.repeat(2001)));

    expect(await services.syncOutbox()).toBe('done');
    expect((await services.failedItems()).map((e) => e.id)).toEqual([ID.n1]);
    await services.removeFailed(ID.n1);
    expect(await services.failedItems()).toEqual([]);
  });
});

describe('account switches (one session check for every request)', () => {
  test('a switch while the queue is being read sends nothing', async () => {
    const t = setup();
    await t.services.outboxFor(A).add(note(ID.n1));
    t.during.read = () => session.signIn(B, TOKEN_B);

    expect(await t.services.syncOutbox()).toBe('stale');
    expect(t.requests).toEqual([]);
    expect(await t.services.outboxFor(A).list()).toHaveLength(1);
    expect(await t.services.outboxFor(B).list()).toEqual([]);
  });

  test('a switch during the first save stops the drain, keeps the entry in its own queue, and a later retry is safe', async () => {
    const t = setup();
    await t.services.outboxFor(A).add(note(ID.n1));
    await t.services.outboxFor(A).add(note(ID.n2));
    t.during.request = () => session.signIn(B, TOKEN_B);

    expect(await t.services.syncOutbox()).toBe('stale');
    expect(t.requests.map((r) => r.idToken)).toEqual([TOKEN_A]);
    expect((await t.services.outboxFor(A).list()).map((e) => e.id)).toEqual([ID.n1, ID.n2]);

    session.signIn(A, TOKEN_A);
    expect(await t.services.syncOutbox()).toBe('done');
    expect(await t.services.outboxFor(A).list()).toEqual([]);
  });

  test('a History answer is dropped after a switch following the pending-entries read', async () => {
    const t = setup();
    t.during.read = () => session.signIn(B, TOKEN_B);

    await expect(t.services.loadHistory()).rejects.toBeInstanceOf(AccountChangedError);
    expect(t.requests).toEqual([]);
  });

  test('a feed answer is dropped after a switch during the request, and nothing is saved for either account', async () => {
    const t = setup();
    t.during.request = () => session.signIn(B, TOKEN_B);

    await expect(t.services.loadFeed()).rejects.toBeInstanceOf(AccountChangedError);
    expect(await t.services.savedFeedFor(A)).toEqual([]);
    expect(await t.services.savedFeedFor(B)).toEqual([]);
  });

  test('A → B → A during a request is still a change: the answer is dropped', async () => {
    const t = setup();
    t.during.request = () => {
      session.signIn(B, TOKEN_B);
      session.signIn(A, TOKEN_A);
    };

    await expect(t.services.loadFeed()).rejects.toBeInstanceOf(AccountChangedError);
    await expect(t.services.loadHistory()).resolves.toMatchObject({ result: 'done' });
  });
});

describe('errors apply to the account that made the request', () => {
  test('a late not_member for A after switching to B marks only A, and leaves B alone', async () => {
    const t = setup();
    await t.services.loadFeed();
    t.backend.setMember(false);
    t.during.request = () => session.signIn(B, TOKEN_B);

    await expect(t.services.loadFeed()).rejects.toBeInstanceOf(AccountChangedError);

    expect(await t.services.isMarkedNotMember(A)).toBe(true);
    expect(await t.services.savedFeedFor(A)).toEqual([]);
    expect(await t.services.isMarkedNotMember(B)).toBe(false);
    expect(session.invalidations).toBe(0);
  });

  test("a late refused token for A after switching to B does not clear B's token", async () => {
    const t = setup();
    session.signIn(A, 'x'.repeat(40));
    await t.services.outboxFor(A).add(note(ID.n1));
    t.during.request = () => session.signIn(B, TOKEN_B);

    await t.services.syncOutbox();

    expect(session.cleared).toEqual(['x'.repeat(40)]);
    expect(session.current!.token).toBe(TOKEN_B);
  });
});

describe('a denial is handled in one place', () => {
  test('a removed member opening Log with an empty queue gets the message: marked, data cleared, session invalidated', async () => {
    const t = setup();
    await t.services.loadFeed();
    t.backend.setMember(false);

    expect(await t.services.syncOutbox()).toBe('done');
    const lastTime = await t.services.loadHistory();

    expect(lastTime.result).toBe('notMember');
    expect(lastTime.rows).toBeNull();
    expect(await t.services.isMarkedNotMember(A)).toBe(true);
    expect(await t.services.savedFeedFor(A)).toEqual([]);
    expect(session.invalidations).toBe(1);
  });

  test('once marked, reads answer notMember without asking the script', async () => {
    const t = setup();
    t.backend.setMember(false);
    await t.services.loadHistory();
    const before = t.requests.length;

    expect((await t.services.loadHistory()).result).toBe('notMember');
    expect((await t.services.loadFeed()).result).toBe('notMember');
    expect(t.requests.length).toBe(before);
  });

  test('a member again: the quiet re-check clears the mark (marked → added → opens at Log)', async () => {
    const t = setup();
    t.backend.setMember(false);
    await t.services.loadHistory();
    expect(await t.services.isMarkedNotMember(A)).toBe(true);

    t.backend.setMember(true);

    expect(await t.services.recheckMembership()).toBe(true);
    expect(await t.services.isMarkedNotMember(A)).toBe(false);
  });

  test('the re-check stays marked while still not a member', async () => {
    const t = setup();
    t.backend.setMember(false);
    await t.services.loadHistory();

    expect(await t.services.recheckMembership()).toBe(false);
    expect(await t.services.isMarkedNotMember(A)).toBe(true);
  });
});

describe('reads', () => {
  test('History and last time share the last good Workouts for the account; offline uses them', async () => {
    const t = setup();
    await t.services.outboxFor(A).add(note(ID.n1));
    await t.services.syncOutbox();

    const online = await t.services.loadHistory();
    jest.mocked(isOnline).mockReturnValue(false);
    const offline = await t.services.loadHistory();

    expect(online.rows!.workouts.map((w) => w.id)).toEqual([ID.n1]);
    expect(online.rows!.workouts[0].sets[0]).toMatchObject({ exercise: 'Squat', reps: 5 });
    expect(offline).toMatchObject({ result: 'offline', rows: online.rows });
  });

  test('the feed is saved per account and shown offline', async () => {
    const t = setup();
    const online = await t.services.loadFeed();
    jest.mocked(isOnline).mockReturnValue(false);
    const offline = await t.services.loadFeed();

    expect(online.items.length).toBeGreaterThan(0);
    expect(offline).toMatchObject({ result: 'offline', items: online.items });
    expect(await t.services.savedFeedFor(B)).toEqual([]);
  });
});

describe('final round: denial and recheck are serialised and tied to their session', () => {
  const whoamis = (t: ReturnType<typeof setup>) => t.requests.filter((r) => r.action === 'whoami').length;

  test('the mark and the invalidation happen at once, before any storage write', async () => {
    const t = setup();
    t.backend.setMember(false);
    const atFirstWrite: { invalidations: number; marked: Promise<boolean> }[] = [];
    t.during.onWrite = () => {
      if (atFirstWrite.length === 0)
        atFirstWrite.push({ invalidations: session.invalidations, marked: t.services.isMarkedNotMember(A) });
    };

    await t.services.loadHistory();

    expect(atFirstWrite[0].invalidations).toBe(1);
    expect(await atFirstWrite[0].marked).toBe(true);
  });

  test('an older successful feed save cannot repopulate the saved feed during denial cleanup', async () => {
    const t = setup();
    // An older feed read for A is in the middle of saving its copy when A is denied.
    let release!: () => void;
    t.during.holdWrite = new Promise<void>((r) => (release = r));
    const older = t.services.loadFeed();
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    t.backend.setMember(false);
    const denial = t.services.loadHistory();
    release();
    await Promise.allSettled([older, denial]);

    expect(await t.services.savedFeedFor(A)).toEqual([]);
    expect(await t.services.isMarkedNotMember(A)).toBe(true);
  });

  test('a switch during denial cleanup does not touch the new account', async () => {
    const t = setup();
    t.backend.setMember(false);
    let release!: () => void;
    t.during.holdWrite = new Promise<void>((r) => (release = r));

    const denial = t.services.loadHistory();
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    session.signIn(B, TOKEN_B);
    const generationOfB = session.current!.generation;
    release();
    await denial.catch(() => {});

    expect(session.invalidations).toBe(1);
    expect(session.current!.generation).toBe(generationOfB);
    expect(await t.services.isMarkedNotMember(B)).toBe(false);
    expect(await t.services.isMarkedNotMember(A)).toBe(true);
  });

  test('the recheck keeps its own session: a switch while it reads the mark asks nothing and clears nothing', async () => {
    const t = setup();
    t.backend.setMember(false);
    await t.services.loadHistory();
    t.backend.setMember(true);
    session.signIn(A, TOKEN_A);
    const before = whoamis(t);
    // After a restart the mark is only in storage, so the recheck reads it; the switch happens then.
    const restarted = t.restart();
    t.during.read = () => session.signIn(B, TOKEN_B);

    expect(await restarted.recheckMembership()).toBe(false);
    expect(whoamis(t)).toBe(before);
    expect(await restarted.isMarkedNotMember(A)).toBe(true);
  });

  test('the recheck is stale if the session changes during its last write', async () => {
    const t = setup();
    t.backend.setMember(false);
    await t.services.loadHistory();
    t.backend.setMember(true);
    session.signIn(A, TOKEN_A);
    t.during.onWrite = () => session.signIn(B, TOKEN_B);

    expect(await t.services.recheckMembership()).toBe(false);
  });

  test('refreshing the feed after a denial asks whoami only when the user asks for it (at most one per denial)', async () => {
    const t = setup();
    t.backend.setMember(false);
    await t.services.loadHistory();
    session.signIn(A, TOKEN_A);

    // What the session listener does after the denial's invalidation: no recheck.
    await t.services.refreshFeed({ recheck: false });
    expect(whoamis(t)).toBe(0);

    // ↻ Refresh by the user: one quiet recheck.
    await t.services.refreshFeed({ recheck: true });
    expect(whoamis(t)).toBe(1);
  });
});

describe('the open Workout', () => {
  test('Start, a voice note and a form Save, then Finish: one Workout is queued, sent, and in History', async () => {
    const t = setup();
    jest.mocked(isOnline).mockReturnValue(false);
    await t.services.startWorkout();
    expect((await t.services.addVoiceNote('felt strong')).ok).toBe(true);
    expect((await t.services.addSets([{ ...SQUAT, reps: 5, weight_kg: 100 }])).ok).toBe(true);

    expect(await t.services.finishWorkout()).toEqual({ ok: true });
    expect(await t.services.openWorkout()).toBeNull();
    expect((await t.services.loadHistory()).waiting.map((w) => w.sets[0].exercise)).toEqual(['Squat']);

    jest.mocked(isOnline).mockReturnValue(true);
    expect(await t.services.syncOutbox()).toBe('done');
    const history = await t.services.loadHistory();
    expect(history.waiting).toEqual([]);
    expect(history.rows!.workouts).toHaveLength(1);
    expect(history.rows!.workouts[0]).toMatchObject({
      voice_notes: [{ text: 'felt strong' }],
      sets: [{ exercise: 'Squat', position: 1, reps: 5, weight_kg: 100 }],
    });
  });

  test('Finish needs something in the Workout, and nothing is posted before Finish', async () => {
    const t = setup();
    await t.services.startWorkout();

    expect(await t.services.finishWorkout()).toEqual({ ok: false, error: 'Add a voice note or a set first.' });
    await t.services.addVoiceNote('note');
    await t.services.syncOutbox();
    expect(t.requests).toEqual([]);
  });

  test('it is kept on the phone: a restart resumes it; Start again keeps the same one', async () => {
    const t = setup();
    const started = await t.services.startWorkout();
    await t.services.addVoiceNote('note');

    const resumed = await t.restart().openWorkout();
    expect(resumed?.id).toBe(started!.id);
    expect(resumed?.items).toHaveLength(1);
    expect((await t.restart().startWorkout())!.id).toBe(started!.id);
  });

  test('items can be removed; Discard drops it all', async () => {
    const t = setup();
    await t.services.startWorkout();
    const added = await t.services.addVoiceNote('note');
    const itemId = added.ok ? added.workout.items[0].id : '';

    expect((await t.services.removeWorkoutItem(itemId))!.items).toEqual([]);
    await t.services.discardWorkout();
    expect(await t.services.openWorkout()).toBeNull();
    expect(await t.services.outboxFor(A).list()).toEqual([]);
  });

  test("each account has its own open Workout; another account never adds to or sees A's", async () => {
    const t = setup();
    await t.services.startWorkout();
    await t.services.addVoiceNote("A's note");

    session.signIn(B, TOKEN_B);
    expect(await t.services.openWorkout()).toBeNull();
    expect((await t.services.addVoiceNote("B's note")).ok).toBe(false);

    session.signIn(A, TOKEN_A);
    expect((await t.services.openWorkout())!.items.map((i) => (i.kind === 'voice' ? i.text : ''))).toEqual([
      "A's note",
    ]);
  });

  test('a limit reached keeps the Workout as it was', async () => {
    const t = setup();
    await t.services.startWorkout();

    expect(await t.services.addSets(Array.from({ length: 101 }, () => ({ ...SQUAT, reps: 1, weight_kg: 1 })))).toEqual({
      ok: false,
      error: 'Too many sets: at most 100 in one workout.',
    });
    expect((await t.services.openWorkout())!.items).toEqual([]);
  });
});

describe('the exercise catalog', () => {
  test('loads the group catalog, keeps a copy for offline, and shows exercises still waiting', async () => {
    const t = setup();
    const online = await t.services.loadExercises();
    expect(online.result).toBe('done');
    expect(online.exercises.some((e) => e.name === 'Squat')).toBe(true);

    jest.mocked(isOnline).mockReturnValue(false);
    const added = await t.services.addExercise('back', '  Cable   row ');
    const offline = await t.services.loadExercises();

    expect(added).toMatchObject({ ok: true, exercise: { category: 'back', name: 'Cable row' } });
    expect(offline.result).toBe('offline');
    expect(offline.exercises.length).toBe(online.exercises.length + 1);
  });

  test('a name already in the category (ignoring case and spaces) is reused, not queued', async () => {
    const t = setup();
    await t.services.loadExercises();

    const added = await t.services.addExercise('legs', 'SQUAT ');

    expect(added).toEqual({
      ok: true,
      exercise: { id: SQUAT.exercise_id, category: 'legs', name: 'Squat', name_ja: 'スクワット' },
    });
    expect(await t.services.outboxFor(A).list()).toEqual([]);
  });

  test('a name must be 1 to 60 characters', async () => {
    const t = setup();

    expect(await t.services.addExercise('back', '   ')).toEqual({ ok: false, error: 'Give the exercise a name.' });
    expect(await t.services.addExercise('back', 'x'.repeat(61))).toEqual({
      ok: false,
      error: 'Exercise names are at most 60 characters.',
    });
  });

  test('added offline and used in a Workout: sent first, then the Workout with it', async () => {
    const t = setup();
    jest.mocked(isOnline).mockReturnValue(false);
    const added = await t.services.addExercise('back', 'Cable row');
    if (!added.ok) throw new Error(added.error);
    await t.services.startWorkout();
    await t.services.addSets([
      { exercise_id: added.exercise.id, exercise: 'Cable row', category: 'back', reps: 12, weight_kg: 40 },
    ]);
    await t.services.finishWorkout();

    jest.mocked(isOnline).mockReturnValue(true);
    expect(await t.services.syncOutbox()).toBe('done');

    expect(t.requests.map((r) => r.action)).toEqual(['addExercise', 'saveWorkout']);
    expect((await t.services.loadHistory()).rows!.workouts[0].sets[0]).toMatchObject({
      exercise_id: added.exercise.id,
      exercise: 'Cable row',
    });
  });

  test('when someone else added the same name first, the Workout is sent with their id, and last time agrees', async () => {
    const t = setup();
    // A stale catalog on this phone, offline: the phone makes its own id for "Cable row".
    jest.mocked(isOnline).mockReturnValue(false);
    const mine = await t.services.addExercise('back', 'Cable row');
    if (!mine.ok) throw new Error(mine.error);
    // Meanwhile another member adds it.
    jest.mocked(isOnline).mockReturnValue(true);
    const theirs = await t.services.api.addExercise(
      { id: '00000000-0000-4000-8000-0000000000aa', category: 'back', name: 'cable  ROW' },
      TOKEN_A,
    );
    await t.services.startWorkout();
    await t.services.addSets([
      { exercise_id: mine.exercise.id, exercise: 'Cable row', category: 'back', reps: 12, weight_kg: 40 },
    ]);
    await t.services.finishWorkout();

    await t.services.syncOutbox();

    const history = await t.services.loadHistory();
    expect(history.rows!.workouts[0].sets[0].exercise_id).toBe(theirs.id);
    expect((await t.services.loadExercises()).aliases).toEqual({ [mine.exercise.id]: theirs.id });
  });

  test('a denial deletes the saved catalog copy too', async () => {
    const t = setup();
    await t.services.loadExercises();
    t.backend.setMember(false);
    await t.services.loadHistory();

    expect(await AsyncStorage.getItem(`roku-pack.exercises.${A}`)).toBeNull();
    expect(await t.restart().loadExercises()).toMatchObject({ result: 'notMember', exercises: [] });
  });
});

describe('Finish survives a crash between its writes', () => {
  const workoutKey = `roku-pack.workout.${A}`;
  const outboxKey = `roku-pack.outbox.${A}`;

  // Finishes a Workout with one voice note, crashing at the nth write to `key`.
  async function finishAndCrash(t: ReturnType<typeof setup>, key: string, nth: number) {
    await t.services.startWorkout();
    await t.services.addVoiceNote('note');
    let writes = 0;
    t.during.onWrite = (written) => {
      if (written === key && ++writes === nth) {
        t.during.onWrite = null;
        throw new Error('app closed');
      }
    };
    await expect(t.services.finishWorkout()).rejects.toThrow('app closed');
  }

  test('closed after queueing, before the open Workout was removed: on reopen it is finished, and cannot be edited', async () => {
    const t = setup();
    jest.mocked(isOnline).mockReturnValue(false);
    await finishAndCrash(t, workoutKey, 2);

    const reopened = t.restart();
    expect(await reopened.openWorkout()).toBeNull();
    expect((await reopened.addVoiceNote('late')).ok).toBe(false);
    expect((await reopened.outboxFor(A).list()).map((i) => i.kind)).toEqual(['workout']);
    const next = await reopened.startWorkout();
    expect(next!.id).not.toBe((await reopened.outboxFor(A).list())[0].id);
  });

  test('closed before it was queued: on reopen it is queued once, as it was at Finish', async () => {
    const t = setup();
    jest.mocked(isOnline).mockReturnValue(false);
    await finishAndCrash(t, outboxKey, 1);

    const reopened = t.restart();
    expect(await reopened.openWorkout()).toBeNull();
    const queued = await reopened.outboxFor(A).list();
    expect(queued).toHaveLength(1);
    expect(queued[0].kind === 'workout' && queued[0].workout.voice_notes.map((n) => n.text)).toEqual(['note']);
  });

  test('closed before the removal, and the drain sent it before the reopen: still one Workout, nothing to edit', async () => {
    const t = setup();
    await finishAndCrash(t, workoutKey, 2);
    expect(await t.services.syncOutbox()).toBe('done');

    const reopened = t.restart();
    expect(await reopened.openWorkout()).toBeNull();
    await reopened.syncOutbox();
    expect((await reopened.loadHistory()).rows!.workouts).toHaveLength(1);
    expect(await reopened.outboxFor(A).list()).toEqual([]);
  });

  test('an open Workout whose id is already queued is treated as finished', async () => {
    const t = setup();
    const open = await t.services.startWorkout();
    await t.services.outboxFor(A).add(note(open!.id));

    expect(await t.restart().openWorkout()).toBeNull();
  });
});

test('an expired token is renewed quietly before loading history', async () => {
  const { services } = setup();
  session.current!.token = null;
  session.renew = async () => {
    session.signIn(A, TOKEN_A);
    return TOKEN_A;
  };
  const loaded = await services.loadHistory();
  expect(loaded.result).toBe('done');
  session.renew = null;
});

test('history is kept on the phone, so an expired token still shows workouts', async () => {
  const first = setup();
  expect((await first.services.loadHistory()).result).toBe('done');
  // A fresh app run (new services) with an expired token Google will not renew.
  const second = first.restart();
  session.current!.token = null;
  const loaded = await second.loadHistory();
  expect(loaded.result).toBe('needsSignIn');
  expect(loaded.rows).not.toBeNull();
});

test('local-only methods do not trigger Google renewal when the token is expired', async () => {
  const { services } = setup();
  await services.startWorkout();
  await services.addVoiceNote('squat 60kg 10');
  session.current!.token = null;
  let renewals = 0;
  session.renew = async () => {
    renewals += 1;
    throw new Error('refused');
  };
  expect(await services.openWorkout()).not.toBeNull();
  expect(await services.waitingItems()).toEqual([]);
  expect(await services.failedItems()).toEqual([]);
  expect((await services.finishWorkout()).ok).toBe(true);
  expect(await services.waitingItems()).toHaveLength(1);
  expect(renewals).toBe(0);
  session.renew = null;
});
test('convertWorkoutVoiceNotes handles offline, needsSignIn, and done results', async () => {
  const { services } = setup();
  jest.mocked(isOnline).mockReturnValue(false);
  expect(await services.convertWorkoutVoiceNotes(SEED_WORKOUT_ID)).toEqual({ result: 'offline', converted: 0 });

  jest.mocked(isOnline).mockReturnValue(true);
  session.current!.token = null;
  expect(await services.convertWorkoutVoiceNotes(SEED_WORKOUT_ID)).toEqual({ result: 'needsSignIn', converted: 0 });

  session.signIn(A, TOKEN_A);
  // Seed workout belongs to friend, so backend returns not_found -> ApiError -> 'failed'.
  expect(await services.convertWorkoutVoiceNotes(SEED_WORKOUT_ID)).toEqual({ result: 'failed', converted: 0 });
});

test('deleteWorkout and updateWorkoutSets handle offline, needsSignIn, failed, and done results', async () => {
  const t = setup();
  await t.services.outboxFor(A).add(note(ID.n1));
  await t.services.syncOutbox();

  jest.mocked(isOnline).mockReturnValue(false);
  expect(await t.services.deleteWorkout(ID.n1)).toBe('offline');
  expect(await t.services.updateWorkoutSets(ID.n1, [])).toBe('offline');

  jest.mocked(isOnline).mockReturnValue(true);
  session.current!.token = null;
  expect(await t.services.deleteWorkout(ID.n1)).toBe('needsSignIn');
  expect(await t.services.updateWorkoutSets(ID.n1, [])).toBe('needsSignIn');

  session.signIn(A, TOKEN_A);
  // Seed workout belongs to friend, so backend returns not_found -> 'failed'.
  expect(await t.services.deleteWorkout(SEED_WORKOUT_ID)).toBe('failed');

  const updatedSets = [{ exercise_id: SQUAT.exercise_id, position: 1, reps: 10, weight_kg: 120 }];
  expect(await t.services.updateWorkoutSets(ID.n1, updatedSets)).toBe('done');
  const afterUpdate = await t.services.loadHistory();
  expect(afterUpdate.rows!.workouts[0].sets).toMatchObject([
    { exercise_id: SQUAT.exercise_id, position: 1, reps: 10, weight_kg: 120 },
  ]);

  expect(await t.services.deleteWorkout(ID.n1)).toBe('done');
  const afterDelete = await t.services.loadHistory();
  expect(afterDelete.rows!.workouts).toEqual([]);
});

test('getCachedPet returns saved pet immediately from storage and null when absent or signed out', async () => {
  const first = setup();
  expect(await first.services.getCachedPet()).toBeNull();

  await first.services.savePet({ species: 'shiba', name: 'Roku' });
  expect(await first.services.getCachedPet()).toEqual({ species: 'shiba', name: 'Roku' });

  // A fresh app run reads the cached pet directly from storage even while offline.
  const second = first.restart();
  jest.mocked(isOnline).mockReturnValue(false);
  expect(await second.getCachedPet()).toEqual({ species: 'shiba', name: 'Roku' });

  // Switching to another account or signing out does not leak the previous user's pet.
  session.signIn(B, TOKEN_B);
  expect(await second.getCachedPet()).toBeNull();
  session.current = null;
  expect(await second.getCachedPet()).toBeNull();
});
