import AsyncStorage from '@react-native-async-storage/async-storage';

import { createApiClient } from '../src/api-client';
import { isOnline } from '../src/connectivity';
import { createDemoBackend } from '../src/demo/demo-backend';
import { makeDemoIdToken } from '../src/demo/demo-identity';
import { makeEntry } from '../src/entry';
import { AccountChangedError, createServices } from '../src/services';

// A fake session the tests can switch at any moment: who is signed in, their token, a generation.
const session = {
  current: null as null | { sub: string; email: string; token: string | null; generation: number },
  generation: 0,
  signIn(sub: string, token: string | null) {
    session.generation += 1;
    session.current = { sub, email: `${sub}@example.com`, token, generation: session.generation };
  },
  cleared: [] as string[],
  invalidations: 0,
};
jest.mock('../src/auth', () => ({
  getSession: () => session.current && { ...session.current },
  getIdToken: () => session.current?.token ?? null,
  getSignedInUser: () => session.current,
  clearIdTokenIf: (token: string) => {
    session.cleared.push(token);
    if (session.current?.token === token) session.current.token = null;
  },
  invalidateSession: () => {
    session.invalidations += 1;
    session.generation += 1;
    if (session.current) session.current.generation = session.generation;
  },
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../src/connectivity', () => ({ isOnline: jest.fn() }));
// The app-wide instance is not used here; each test builds its own on the demo backend.
jest.mock('../src/demo/demo-backend', () => ({ ...jest.requireActual('../src/demo/demo-backend'), getDemoBackend: () => ({ fetch: undefined }) }));

const NOW = Date.parse('2026-12-12T20:00:00Z');
// The demo backend knows one member: the demo user. "Account B" is someone else signed in on the phone.
const TOKEN_A = makeDemoIdToken(NOW);
const TOKEN_B = 'b'.repeat(40);
const A = 'demo-you';
const B = 'user-b';
const ID = { n1: '00000000-0000-4000-8000-000000000001', n2: '00000000-0000-4000-8000-000000000002' };
const note = (id: string) => makeEntry('squat 80 5x5', new Date(NOW), id);

// Services on the demo backend (the real script rules). `during.request` runs inside the next request,
// `during.read` inside the next storage read: e.g. to switch accounts while it is in flight.
function setup(options: { url?: string } = {}) {
  const data = new Map<string, string>();
  const backend = createDemoBackend({ getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }, () => isOnline(), () => NOW);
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
  const api = createApiClient({ url: options.url ?? 'demo', getIdToken: () => session.current?.token ?? null, fetchFn });
  // A new services on the same storage, as after the app restarts (nothing held in memory).
  const restart = () => createServices(api, storage);
  return { backend, during, requests, restart, services: createServices(api, storage) };
}

beforeEach(async () => {
  await AsyncStorage.clear();
  session.signIn(A, TOKEN_A);
  session.cleared = [];
  session.invalidations = 0;
  jest.mocked(isOnline).mockReturnValue(true);
});

describe('syncOutbox', () => {
  test('is done, with nothing to send, when nothing is waiting', async () => {
    expect(await setup().services.syncOutbox()).toBe('done');
  });

  test("sends the signed-in account's waiting entries with its token", async () => {
    const { services, requests } = setup();
    await services.outboxFor(A).add(note(ID.n1));

    expect(await services.syncOutbox()).toBe('done');
    expect(await services.outboxFor(A).list()).toEqual([]);
    expect(requests.map((r) => [r.action, r.idToken])).toEqual([['save', TOKEN_A]]);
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
    await services.outboxFor(A).add({ ...note(ID.n1), raw_text: 'x'.repeat(5001) });

    expect(await services.syncOutbox()).toBe('done');
    expect((await services.failedEntries()).map((e) => e.id)).toEqual([ID.n1]);
    await services.removeFailed(ID.n1);
    expect(await services.failedEntries()).toEqual([]);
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
  test('History and last time share the last good rows for the account; offline uses them', async () => {
    const t = setup();
    await t.services.outboxFor(A).add(note(ID.n1));
    await t.services.syncOutbox();

    const online = await t.services.loadHistory();
    jest.mocked(isOnline).mockReturnValue(false);
    const offline = await t.services.loadHistory();

    expect(online.rows!.workouts.map((w) => w.id)).toEqual([ID.n1]);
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
      if (atFirstWrite.length === 0) atFirstWrite.push({ invalidations: session.invalidations, marked: t.services.isMarkedNotMember(A) });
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
