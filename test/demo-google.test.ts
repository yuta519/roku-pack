import { createDemoGoogle } from '../src/demo/demo-google';
import { makeEntry } from '../src/entry';
import { createOutbox } from '../src/outbox';
import { createSheetsClient, GoogleApiError, SheetMissingError } from '../src/sheets-client';

const entry = makeEntry('squat 80 5x5', new Date('2026-12-11T00:42:05Z'), 'id-1');

function setup() {
  const data = new Map<string, string>();
  let storageFull = false;
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (storageFull) throw new Error('QuotaExceededError');
      data.set(key, value);
    },
    removeItem: (key: string) => void data.delete(key),
  };
  let online = true;
  const open = () => {
    const google = createDemoGoogle(storage, () => online);
    return { google, client: createSheetsClient(() => 'demo-token', google.fetch) };
  };
  return {
    open,
    data,
    goOffline: () => (online = false),
    goOnline: () => (online = true),
    setStorageFull: (full: boolean) => (storageFull = full),
  };
}

test('keeps the sheet and its rows across a reload', async () => {
  const { open } = setup();
  const first = open();
  const sheetId = await first.client.findOrCreateSheet();
  await first.client.appendEntry(sheetId, entry);

  const afterReload = open();

  expect(await afterReload.client.findOrCreateSheet()).toBe(sheetId);
  expect(await afterReload.client.readEntries(sheetId)).toEqual([entry]);
});

test('refuses calls while offline, like a phone with no signal', async () => {
  const { open, goOffline, goOnline } = setup();
  const { client } = open();
  const sheetId = await client.createSheet();

  goOffline();
  await expect(client.appendEntry(sheetId, entry)).rejects.toBeInstanceOf(TypeError);

  goOnline();
  await client.appendEntry(sheetId, entry);
  expect(await client.readIds(sheetId)).toEqual(new Set(['id-1']));
});

test('a deleted sheet is reported missing, also after a reload', async () => {
  const { open } = setup();
  const first = open();
  const sheetId = await first.client.createSheet();

  first.google.deleteSheets();

  await expect(first.client.assertSheetExists(sheetId)).rejects.toBeInstanceOf(SheetMissingError);
  await expect(open().client.assertSheetExists(sheetId)).rejects.toBeInstanceOf(SheetMissingError);
});

test('fail next send makes only the next send fail, not reads before it', async () => {
  const { open } = setup();
  const { google, client } = open();
  const sheetId = await client.createSheet();

  google.failNextSend();
  // Opening History reads the sheet; that must not use up the failure.
  await client.readEntries(sheetId);
  await client.assertSheetExists(sheetId);

  await expect(client.appendEntry(sheetId, entry)).rejects.toBeInstanceOf(GoogleApiError);
  await client.appendEntry(sheetId, entry);
  expect(await client.readIds(sheetId)).toEqual(new Set(['id-1']));
});

test('does not lose a note when saving the demo sheet fails', async () => {
  const { open, setStorageFull } = setup();
  const { client } = open();
  const sheetId = await client.createSheet();
  const outboxData = new Map<string, string>();
  const outbox = createOutbox(
    {
      getItem: async (key) => outboxData.get(key) ?? null,
      setItem: async (key, value) => {
        outboxData.set(key, value);
      },
    },
    client,
  );
  await outbox.add(entry);

  setStorageFull(true);
  await expect(outbox.send(sheetId)).rejects.toThrow('QuotaExceededError');
  expect(await client.readIds(sheetId)).toEqual(new Set());
  expect(await outbox.list()).toEqual([entry]);

  setStorageFull(false);
  await outbox.send(sheetId);
  expect(await outbox.list()).toEqual([]);
  expect(await open().client.readEntries(sheetId)).toEqual([entry]);
});

test('a failed save does not create or delete a sheet', async () => {
  const { open, setStorageFull } = setup();
  const { google, client } = open();
  const sheetId = await client.createSheet();

  setStorageFull(true);
  await expect(client.createSheet()).rejects.toThrow('QuotaExceededError');
  expect(() => google.deleteSheets()).toThrow('QuotaExceededError');
  setStorageFull(false);

  expect(await client.findOrCreateSheet()).toBe(sheetId);
  await client.assertSheetExists(sheetId);
});

test('keeps the demo sheets under the demo.roku-pack key', async () => {
  const { open, data } = setup();
  await open().client.createSheet();

  expect([...data.keys()]).toEqual(['demo.roku-pack.sheets']);
});

test('the demo sheet has a sets tab, keeps form sets across a reload, and Fail next send fails a form send', async () => {
  const { open } = setup();
  const first = open();
  const sheetId = await first.client.findOrCreateSheet();
  const sets = [{ exercise: 'Squat', set: 1, reps: 5, weight_kg: 100 }];

  first.google.failNextSend();
  await expect(first.client.appendSets(sheetId, 'form-1', sets)).rejects.toBeInstanceOf(GoogleApiError);
  await first.client.appendSets(sheetId, 'form-1', sets);

  expect(await open().client.readSetEntryIds(sheetId)).toEqual(new Set(['form-1']));
});

test.each([
  ['the old shape (no tabs)', JSON.stringify([{ id: 'sheet-1', name: 'Roku Pack Workout Log', trashed: false, tab: 'workouts', rows: [['id']] }])],
  ['broken JSON', '{not json'],
  ['not a list', JSON.stringify({ sheets: [] })],
])('starts the demo store fresh instead of crashing on %s', async (_, stored) => {
  const { open, data } = setup();
  data.set('demo.roku-pack.sheets', stored);
  data.set('demo.roku-pack.sheetId', 'sheet-1');

  const { client } = open();
  const sheetId = await client.findOrCreateSheet();
  await client.appendEntry(sheetId, entry);

  expect(sheetId).toBe('sheet-1');
  expect(await client.readEntries(sheetId)).toEqual([entry]);
  expect(JSON.parse(data.get('demo.roku-pack.sheets')!)[0].tabs.workouts).toHaveLength(2);
  expect(data.has('demo.roku-pack.sheetId')).toBe(false);
});
