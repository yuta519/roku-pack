import { ApiError } from '../src/api-client';
import { makeEntry, type Entry } from '../src/entry';
import { createOutbox, type KeyValueStorage } from '../src/outbox';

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

const entry = (n: number) => makeEntry(`set ${n}`, new Date(`2026-12-10T1${n}:00:00Z`), `id-${n}`);

// A fake script: records saves and the token each was sent with; can fail on demand.
function fakeApi() {
  const api = {
    saved: [] as string[],
    tokens: [] as string[],
    failAfter: Infinity,
    error: () => new TypeError('Failed to fetch') as Error,
    // Entries the script refuses for good (bad data or someone else's id).
    refuse: new Map<string, string>(),
    onSave: () => {},
    async save(e: Entry, idToken: string) {
      if (api.saved.length >= api.failAfter) throw api.error();
      const refusal = api.refuse.get(e.id);
      if (refusal) throw new ApiError(refusal);
      api.saved.push(e.id);
      api.tokens.push(idToken);
      api.onSave();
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

test('sends entries in order and empties the outbox', async () => {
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

test('every entry of a drain is sent with that drain\'s token', async () => {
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
