import { makeEntry } from '../src/entry';
import { createOutbox, type KeyValueStorage } from '../src/outbox';
import { createSheetsClient, SheetMissingError } from '../src/sheets-client';
import { createFakeGoogle } from '../src/demo/fake-google';

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return {
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => {
      data.set(key, value);
    },
  };
}

const entry = (n: number) =>
  makeEntry(`set ${n}`, new Date(`2026-12-10T1${n}:00:00Z`), `id-${n}`);

async function setup() {
  const google = createFakeGoogle({ recordRequests: true });
  const client = createSheetsClient(() => 'token', google.fetch);
  const sheetId = await client.createSheet();
  const storage = memoryStorage();
  const outbox = createOutbox(storage, client);
  const sheetIds = () => google.sheets.find((s) => s.id === sheetId)!.rows.slice(1).map((r) => r[0]);
  return { google, client, sheetId, storage, outbox, sheetIds };
}

test('sends entries in order and empties the outbox', async () => {
  const { outbox, sheetId, sheetIds } = await setup();
  await outbox.add(entry(1));
  await outbox.add(entry(2));
  await outbox.add(entry(3));

  await outbox.send(sheetId);

  expect(sheetIds()).toEqual(['id-1', 'id-2', 'id-3']);
  expect(await outbox.list()).toEqual([]);
});

test('keeps unsent entries on failure, and a retry sends them in order', async () => {
  const { google, outbox, sheetId, sheetIds } = await setup();
  await outbox.add(entry(1));
  await outbox.add(entry(2));
  await outbox.add(entry(3));
  google.appendsBeforeNetworkError = 1;

  await expect(outbox.send(sheetId)).rejects.toThrow('Network request failed');
  expect(sheetIds()).toEqual(['id-1']);
  expect((await outbox.list()).map((e) => e.id)).toEqual(['id-2', 'id-3']);

  google.appendsBeforeNetworkError = Infinity;
  await outbox.send(sheetId);
  expect(sheetIds()).toEqual(['id-1', 'id-2', 'id-3']);
  expect(await outbox.list()).toEqual([]);
});

test('does not save an entry twice when a retry follows a lost reply', async () => {
  const { google, outbox, sheetId, sheetIds } = await setup();
  await outbox.add(entry(1));
  google.loseNextAppendResponse = true;

  await expect(outbox.send(sheetId)).rejects.toThrow();
  expect(sheetIds()).toEqual(['id-1']);
  expect((await outbox.list()).map((e) => e.id)).toEqual(['id-1']);

  await outbox.send(sheetId);
  expect(sheetIds()).toEqual(['id-1']);
  expect(google.appendCount).toBe(1);
  expect(await outbox.list()).toEqual([]);
});

test('keeps entries when the sheet is missing, then sends them to a new sheet', async () => {
  const { google, client, outbox, sheetId } = await setup();
  await outbox.add(entry(1));
  google.sheets[0].trashed = true;

  await expect(outbox.send(sheetId)).rejects.toBeInstanceOf(SheetMissingError);
  expect((await outbox.list()).map((e) => e.id)).toEqual(['id-1']);

  const newSheetId = await client.findOrCreateSheet();
  expect(newSheetId).not.toBe(sheetId);
  await outbox.send(newSheetId);
  expect(google.sheets.find((s) => s.id === newSheetId)!.rows.slice(1).map((r) => r[0])).toEqual(['id-1']);
  expect(await outbox.list()).toEqual([]);
});

test('sends an entry added during a send, and two sends at once save each row once', async () => {
  const { outbox, sheetId, sheetIds } = await setup();
  await outbox.add(entry(1));

  const first = outbox.send(sheetId);
  const added = outbox.add(entry(2));
  const second = outbox.send(sheetId);
  await Promise.all([first, added, second]);

  expect(sheetIds()).toEqual(['id-1', 'id-2']);
  expect(await outbox.list()).toEqual([]);
});

test('makes no Google calls when the outbox is empty', async () => {
  const { google, outbox, sheetId } = await setup();
  google.requests.length = 0;

  await outbox.send(sheetId);

  expect(google.requests).toEqual([]);
});
