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

// A fake script: records saves; can fail on demand.
function fakeApi() {
  const api = {
    saved: [] as string[],
    failAfter: Infinity,
    error: () => new TypeError('Failed to fetch') as Error,
    async save(e: Entry) {
      if (api.saved.length >= api.failAfter) throw api.error();
      api.saved.push(e.id);
    },
  };
  return api;
}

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

  await outbox.send();

  expect(api.saved).toEqual(['id-1', 'id-2', 'id-3']);
  expect(await outbox.list()).toEqual([]);
});

test('keeps unsent entries on failure, and a retry sends them in order', async () => {
  const { api, outbox } = setup();
  await outbox.add(entry(1));
  await outbox.add(entry(2));
  await outbox.add(entry(3));
  api.failAfter = 1;

  await expect(outbox.send()).rejects.toThrow('Failed to fetch');
  expect((await outbox.list()).map((e) => e.id)).toEqual(['id-2', 'id-3']);

  api.failAfter = Infinity;
  await outbox.send();
  expect(api.saved).toEqual(['id-1', 'id-2', 'id-3']);
});

test('a refused save (e.g. conflict) keeps the entry, so nothing is lost', async () => {
  const { api, outbox } = setup();
  await outbox.add(entry(1));
  api.failAfter = 0;
  api.error = () => new ApiError('conflict');

  await expect(outbox.send()).rejects.toMatchObject({ code: 'conflict' });
  expect(await outbox.list()).toHaveLength(1);
});

test('sends an entry added during a send, and two sends at once save each entry once', async () => {
  const { api, outbox } = setup();
  await outbox.add(entry(1));

  const first = outbox.send();
  const added = outbox.add(entry(2));
  const second = outbox.send();
  await Promise.all([first, added, second]);

  expect(api.saved).toEqual(['id-1', 'id-2']);
  expect(await outbox.list()).toEqual([]);
});

test('makes no calls when the outbox is empty', async () => {
  const { api, outbox } = setup();

  await outbox.send();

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
