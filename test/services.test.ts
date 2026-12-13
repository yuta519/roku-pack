import AsyncStorage from '@react-native-async-storage/async-storage';

import { ApiError, createApiClient } from '../src/api-client';
import { clearIdToken, getIdToken, getSignedInUser } from '../src/auth';
import { isOnline } from '../src/connectivity';
import { createDemoBackend } from '../src/demo/demo-backend';
import { makeDemoIdToken } from '../src/demo/demo-identity';
import { makeEntry } from '../src/entry';
import { AccountChangedError, createServices } from '../src/services';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../src/auth', () => ({ getIdToken: jest.fn(), getSignedInUser: jest.fn(), clearIdToken: jest.fn() }));
jest.mock('../src/connectivity', () => ({ isOnline: jest.fn() }));
// The app-wide instance is not used here; each test builds its own on the demo backend.
jest.mock('../src/demo/demo-backend', () => ({ ...jest.requireActual('../src/demo/demo-backend'), getDemoBackend: () => ({ fetch: undefined }) }));

const NOW = Date.parse('2026-12-12T20:00:00Z');
const userA = { sub: 'user-a', email: 'demo-you@example.com', name: 'A' };
const userB = { sub: 'user-b', email: 'b@example.com', name: 'B' };

// Services on the demo backend (the real script rules) through the API client.
function setup(options: { url?: string } = {}) {
  const data = new Map<string, string>();
  const backend = createDemoBackend({ getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }, () => isOnline(), () => NOW);
  // Runs during the next request, e.g. to switch accounts while it is in flight.
  const during = { next: null as null | (() => void) };
  const fetchFn = (async (url: string, init: never) => {
    const run = during.next;
    during.next = null;
    run?.();
    return backend.fetch(url, init);
  }) as unknown as typeof fetch;
  const api = createApiClient({ url: options.url ?? 'demo', getIdToken: () => getIdToken(), fetchFn });
  return { backend, during, services: createServices(api) };
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(getIdToken).mockReturnValue(makeDemoIdToken(NOW));
  jest.mocked(getSignedInUser).mockReturnValue(userA);
  jest.mocked(clearIdToken).mockClear();
  jest.mocked(isOnline).mockReturnValue(true);
});

const ID = { n1: '00000000-0000-4000-8000-000000000001', fromA: '00000000-0000-4000-8000-00000000000a' };
const note = (id: string) => makeEntry('squat 80 5x5', new Date(NOW), id);

describe('syncOutbox', () => {
  test('is done, with nothing to send, when nothing is waiting', async () => {
    expect(await setup().services.syncOutbox()).toBe('done');
  });

  test("sends the signed-in account's waiting entries to the script", async () => {
    const { services } = setup();
    await services.currentOutbox()!.add(note(ID.n1));

    expect(await services.syncOutbox()).toBe('done');
    expect(await services.waitingEntries()).toEqual([]);
    expect((await services.readHistory())!.rows.workouts.map((w) => w.id)).toEqual([ID.n1]);
  });

  test('waits when offline, and needs sign-in with no token or no account', async () => {
    const { services } = setup();
    await services.currentOutbox()!.add(note(ID.n1));

    jest.mocked(isOnline).mockReturnValue(false);
    expect(await services.syncOutbox()).toBe('offline');

    jest.mocked(isOnline).mockReturnValue(true);
    jest.mocked(getIdToken).mockReturnValue(null);
    expect(await services.syncOutbox()).toBe('needsSignIn');

    jest.mocked(getSignedInUser).mockReturnValue(null);
    expect(services.currentOutbox()).toBeNull();
    expect(await services.syncOutbox()).toBe('needsSignIn');
  });

  test('a token the script refuses means sign in again, the token is cleared, and the entry is kept', async () => {
    const { services } = setup();
    await services.currentOutbox()!.add(note(ID.n1));
    jest.mocked(getIdToken).mockReturnValue('x'.repeat(40));

    expect(await services.syncOutbox()).toBe('needsSignIn');
    expect(clearIdToken).toHaveBeenCalled();
    expect(await services.waitingEntries()).toHaveLength(1);
  });

  test('a removed member gets notMember and keeps the entry', async () => {
    const { services, backend } = setup();
    await services.currentOutbox()!.add(note(ID.n1));
    backend.setMember(false);

    expect(await services.syncOutbox()).toBe('notMember');
    expect(await services.waitingEntries()).toHaveLength(1);
  });

  test('a failed send while online is failed', async () => {
    const { services, backend } = setup();
    await services.currentOutbox()!.add(note(ID.n1));
    backend.failNextSend();

    expect(await services.syncOutbox()).toBe('failed');
  });
});

describe('per account', () => {
  test("a second account on the same phone never sends or sees the first account's entries", async () => {
    const { services } = setup();
    await services.currentOutbox()!.add(note(ID.fromA));

    jest.mocked(getSignedInUser).mockReturnValue(userB);
    expect(await services.waitingEntries()).toEqual([]);
    expect(await services.syncOutbox()).toBe('done');

    jest.mocked(getSignedInUser).mockReturnValue(userA);
    expect((await services.waitingEntries()).map((e) => e.id)).toEqual([ID.fromA]);
  });

  test('the saved feed is kept per account', async () => {
    const { services } = setup();
    const { page } = await services.fetchFeed();
    expect(page.items.length).toBeGreaterThan(0);

    expect((await services.loadSavedFeed()).map((i) => i.id)).toEqual(page.items.map((i) => i.id));
    jest.mocked(getSignedInUser).mockReturnValue(userB);
    expect(await services.loadSavedFeed()).toEqual([]);
  });
});

describe('readHistory', () => {
  test('gives null, with no error, when it cannot read: offline, no token, or refused', async () => {
    const { services } = setup();

    jest.mocked(isOnline).mockReturnValue(false);
    expect(await services.readHistory()).toBeNull();

    jest.mocked(isOnline).mockReturnValue(true);
    jest.mocked(getIdToken).mockReturnValue(null);
    expect(await services.readHistory()).toBeNull();

    jest.mocked(getIdToken).mockReturnValue('x'.repeat(40));
    expect(await services.readHistory()).toBeNull();
  });
});

describe('account switches while a request is in flight', () => {
  test('a feed answer for account A is dropped if B signed in meanwhile, and nothing is saved for either', async () => {
    const { services, during } = setup();
    during.next = () => jest.mocked(getSignedInUser).mockReturnValue(userB);

    await expect(services.fetchFeed()).rejects.toBeInstanceOf(AccountChangedError);
    expect(await services.loadSavedFeed()).toEqual([]);
    jest.mocked(getSignedInUser).mockReturnValue(userA);
    expect(await services.loadSavedFeed()).toEqual([]);
  });

  test('a History answer for account A is dropped if B signed in meanwhile', async () => {
    const { services, during } = setup();
    during.next = () => jest.mocked(getSignedInUser).mockReturnValue(userB);

    await expect(services.fetchHistory()).rejects.toBeInstanceOf(AccountChangedError);
    during.next = () => jest.mocked(getSignedInUser).mockReturnValue(userA);
    expect(await services.readHistory()).toBeNull();
  });

  test('answers say which account they are for', async () => {
    const { services } = setup();

    expect((await services.fetchFeed()).sub).toBe('user-a');
    expect((await services.fetchHistory()).sub).toBe('user-a');
  });
});

describe('not a member', () => {
  test("clears that account's saved feed and remembers the answer until a member answer", async () => {
    const { services, backend } = setup();
    await services.fetchFeed();
    expect((await services.loadSavedFeed()).length).toBeGreaterThan(0);
    backend.setMember(false);

    const error = await services.fetchFeed().catch((e) => e);
    expect(await services.handleError(error)).toBe('notMember');

    expect(await services.loadSavedFeed()).toEqual([]);
    expect(await services.isMarkedNotMember()).toBe(true);
    backend.setMember(true);
    await services.confirmMember();
    expect(await services.isMarkedNotMember()).toBe(false);
  });
});

describe('not configured', () => {
  test('no web app URL, or the backend not set up, is notConfigured, not "could not sync"', async () => {
    const { services } = setup({ url: '' });
    await services.currentOutbox()!.add(note(ID.n1));

    expect(await services.syncOutbox()).toBe('notConfigured');
    expect(await services.handleError(new ApiError('not_configured'))).toBe('notConfigured');
  });
});

describe("couldn't save", () => {
  test('an entry the script refuses for good is listed, and can be removed', async () => {
    const { services } = setup();
    // The script refuses a note over the server limit.
    await services.currentOutbox()!.add({ ...note(ID.n1), raw_text: 'x'.repeat(5001) });

    expect(await services.syncOutbox()).toBe('done');
    expect((await services.failedEntries()).map((e) => e.id)).toEqual([ID.n1]);
    await services.removeFailed(ID.n1);
    expect(await services.failedEntries()).toEqual([]);
  });
});
