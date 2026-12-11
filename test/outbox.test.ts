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
  const sheetIds = () => google.sheets.find((s) => s.id === sheetId)!.tabs.workouts.slice(1).map((r) => r[0]);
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
  expect(google.sheets.find((s) => s.id === newSheetId)!.tabs.workouts.slice(1).map((r) => r[0])).toEqual(['id-1']);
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

describe('form entries (sets tab first, workouts row last)', () => {
  const formEntry = (n: number) => ({
    ...entry(n),
    raw_text: `Squat: 5×100kg`,
    sets: [
      { exercise: 'Squat', set: 1, reps: 5, weight_kg: 100 },
      { exercise: 'Squat', set: 2, reps: 5, weight_kg: 100 },
    ],
  });

  async function formSetup() {
    const s = await setup();
    const tabs = () => s.google.sheets.find((x) => x.id === s.sheetId)!.tabs;
    const setRows = () => tabs().sets.slice(1).map((r) => `${r[0]}#${r[2]}`);
    return { ...s, setRows };
  }

  test('saves the sets rows, then the workouts row', async () => {
    const { google, outbox, sheetId, sheetIds, setRows } = await formSetup();
    await outbox.add(formEntry(1));

    await outbox.send(sheetId);

    expect(setRows()).toEqual(['id-1#1', 'id-1#2']);
    expect(sheetIds()).toEqual(['id-1']);
    const appends = google.requests.filter((r) => r.includes(':append'));
    expect(appends[0]).toContain('sets');
    expect(appends[1]).toContain('workouts');
    expect(await outbox.list()).toEqual([]);
  });

  test('a lost reply after the sets append: the retry adds no sets twice', async () => {
    const { google, outbox, sheetId, sheetIds, setRows } = await formSetup();
    await outbox.add(formEntry(1));
    google.loseNextAppendResponse = true;

    await expect(outbox.send(sheetId)).rejects.toThrow();
    expect(setRows()).toEqual(['id-1#1', 'id-1#2']);
    expect(sheetIds()).toEqual([]);
    expect(await outbox.list()).toHaveLength(1);

    await outbox.send(sheetId);
    expect(setRows()).toEqual(['id-1#1', 'id-1#2']);
    expect(sheetIds()).toEqual(['id-1']);
    expect(await outbox.list()).toEqual([]);
  });

  test('a failure between the two appends: the retry adds only the workouts row', async () => {
    const { google, outbox, sheetId, sheetIds, setRows } = await formSetup();
    await outbox.add(formEntry(1));
    google.appendsBeforeNetworkError = 1;

    await expect(outbox.send(sheetId)).rejects.toThrow('Network request failed');
    expect(setRows()).toEqual(['id-1#1', 'id-1#2']);
    expect(sheetIds()).toEqual([]);

    google.appendsBeforeNetworkError = Infinity;
    await outbox.send(sheetId);
    expect(setRows()).toEqual(['id-1#1', 'id-1#2']);
    expect(sheetIds()).toEqual(['id-1']);
  });

  test('a lost reply after the workouts append: the retry adds nothing', async () => {
    const { google, sheetId, sheetIds, setRows } = await formSetup();
    let appends = 0;
    const fetchLosingSecondReply = (async (url: string, init: unknown) => {
      if (url.includes(':append') && ++appends === 2) google.loseNextAppendResponse = true;
      return google.fetch(url, init as RequestInit);
    }) as unknown as typeof fetch;
    const outbox = createOutbox(memoryStorage(), createSheetsClient(() => 'token', fetchLosingSecondReply));
    await outbox.add(formEntry(1));

    await expect(outbox.send(sheetId)).rejects.toThrow();
    expect(sheetIds()).toEqual(['id-1']);

    await outbox.send(sheetId);
    expect(setRows()).toEqual(['id-1#1', 'id-1#2']);
    expect(sheetIds()).toEqual(['id-1']);
    expect(await outbox.list()).toEqual([]);
  });

  test('a failure before the sets append: the retry sends it all once', async () => {
    const { google, outbox, sheetId, sheetIds, setRows } = await formSetup();
    await outbox.add(formEntry(1));
    google.appendsBeforeNetworkError = 0;

    await expect(outbox.send(sheetId)).rejects.toThrow();
    expect(setRows()).toEqual([]);

    google.appendsBeforeNetworkError = Infinity;
    await outbox.send(sheetId);
    expect(setRows()).toEqual(['id-1#1', 'id-1#2']);
    expect(sheetIds()).toEqual(['id-1']);
  });

  test('adds the sets tab to a sheet made before version 1.1, and voice entries do not need it', async () => {
    const { google, outbox } = await formSetup();
    google.sheets.push({ id: 'old', name: 'Roku Pack Workout Log', trashed: false, tabs: { workouts: [['id', 'date', 'raw_text', 'created_at']] } });
    const old = google.sheets.find((s) => s.id === 'old')!;

    await outbox.add(entry(1));
    await outbox.send('old');
    expect(Object.keys(old.tabs)).toEqual(['workouts']);

    await outbox.add(formEntry(2));
    await outbox.send('old');
    expect(old.tabs.sets.map((r) => r[0])).toEqual(['entry_id', 'id-2', 'id-2']);
    expect(old.tabs.workouts.slice(1).map((r) => r[0])).toEqual(['id-1', 'id-2']);
  });
});
