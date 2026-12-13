import { makeEntry } from '../src/entry';
import { AuthError, createSheetsClient, SheetMissingError, SHEET_NAME } from '../src/sheets-client';
import { createFakeGoogle } from '../src/demo/fake-google';

const entry = makeEntry('bench 60 kilo 10 reps then 8', new Date('2026-12-11T00:42:05Z'), 'id-1');

function setup() {
  const google = createFakeGoogle({ recordRequests: true });
  const client = createSheetsClient(() => 'token', google.fetch);
  return { google, client };
}

test('creates the sheet with the workouts and sets tabs and headers when none exists', async () => {
  const { google, client } = setup();

  const id = await client.findOrCreateSheet();

  expect(google.sheets).toEqual([
    {
      id,
      name: SHEET_NAME,
      trashed: false,
      tabs: {
        workouts: [['id', 'date', 'raw_text', 'created_at']],
        sets: [['entry_id', 'exercise', 'set', 'reps', 'weight_kg']],
      },
    },
  ]);
  expect(await client.findOrCreateSheet()).toBe(id);
  expect(google.sheets).toHaveLength(1);
});

test('does not reuse a sheet in the trash', async () => {
  const { google, client } = setup();
  const oldId = await client.createSheet();
  google.sheets[0].trashed = true;

  expect(await client.findOrCreateSheet()).not.toBe(oldId);
});

test('appends an entry as one row and reads it back', async () => {
  const { google, client } = setup();
  const id = await client.createSheet();

  await client.appendEntry(id, entry);

  expect(await client.readEntries(id)).toEqual([entry]);
  expect(await client.readIds(id)).toEqual(new Set(['id-1']));
  expect(google.requests.some((r) => r.includes('valueInputOption=RAW'))).toBe(true);
});

test('reads no rows from a new sheet', async () => {
  const { client } = setup();
  const id = await client.createSheet();

  expect(await client.readEntries(id)).toEqual([]);
  expect(await client.readIds(id)).toEqual(new Set());
});

test('throws AuthError with no token, without calling Google', async () => {
  const google = createFakeGoogle({ recordRequests: true });
  const client = createSheetsClient(() => null, google.fetch);

  await expect(client.findOrCreateSheet()).rejects.toBeInstanceOf(AuthError);
  expect(google.requests).toEqual([]);
});

test('throws AuthError when Google rejects the token', async () => {
  const { google, client } = setup();
  google.rejectTokens = true;

  await expect(client.findOrCreateSheet()).rejects.toBeInstanceOf(AuthError);
});

test('throws SheetMissingError when the sheet is gone or in the trash', async () => {
  const { google, client } = setup();
  const id = await client.createSheet();

  google.sheets[0].trashed = true;
  await expect(client.assertSheetExists(id)).rejects.toBeInstanceOf(SheetMissingError);

  google.sheets.length = 0;
  await expect(client.assertSheetExists(id)).rejects.toBeInstanceOf(SheetMissingError);
  await expect(client.appendEntry(id, entry)).rejects.toBeInstanceOf(SheetMissingError);
});

const formEntry = {
  ...makeEntry('Bench press: 10×60kg, 8×60kg', new Date('2026-12-11T00:42:05Z'), 'form-1'),
  sets: [
    { exercise: 'Bench press', set: 1, reps: 10, weight_kg: 60 },
    { exercise: 'Bench press', set: 2, reps: 8, weight_kg: 60 },
  ],
};

// A sheet made before version 1.1 has only the workouts tab.
function oldSheet(google: ReturnType<typeof createFakeGoogle>) {
  google.sheets.push({ id: 'old-sheet', name: SHEET_NAME, trashed: false, tabs: { workouts: [['id', 'date', 'raw_text', 'created_at']] } });
  return 'old-sheet';
}

test('adds the sets tab with its header to a sheet made before version 1.1', async () => {
  const { google, client } = setup();
  const id = oldSheet(google);

  await client.ensureSetsTab(id);

  expect(google.sheets[0].tabs.sets).toEqual([['entry_id', 'exercise', 'set', 'reps', 'weight_kg']]);
  expect(google.requests.filter((r) => r.includes(':batchUpdate'))).toHaveLength(1);
});

test('leaves an existing sets tab alone', async () => {
  const { google, client } = setup();
  const id = await client.createSheet();

  await client.ensureSetsTab(id);

  expect(google.requests.some((r) => r.includes(':batchUpdate'))).toBe(false);
  expect(Object.keys(google.sheets[0].tabs)).toEqual(['workouts', 'sets']);
});

test('appends one sets row per set and reads back which entries have sets', async () => {
  const { google, client } = setup();
  const id = await client.createSheet();

  await client.appendSets(id, formEntry.id, formEntry.sets);

  expect(google.sheets[0].tabs.sets.slice(1)).toEqual([
    ['form-1', 'Bench press', 1, 10, 60],
    ['form-1', 'Bench press', 2, 8, 60],
  ]);
  expect(await client.readSetEntryIds(id)).toEqual(new Set(['form-1']));
  expect(google.requests.some((r) => r.includes('sets') && r.includes('valueInputOption=RAW'))).toBe(true);
});

test('sends set numbers, reps and kg as numbers', async () => {
  const calls: { url: string; body?: string }[] = [];
  const fetchFn = (async (url: string, init: { body?: string }) => {
    calls.push({ url, body: init.body });
    return { ok: true, status: 200, json: async () => ({}), text: async () => '' };
  }) as unknown as typeof fetch;

  await createSheetsClient(() => 'token', fetchFn).appendSets('id', 'form-1', [
    { exercise: 'Pull-up', set: 1, reps: 12, weight_kg: 0 },
  ]);

  expect(JSON.parse(calls[0].body!).values).toEqual([['form-1', 'Pull-up', 1, 12, 0]]);
});

test('reads the sets rows back with numbers, skipping rows that are not numbers', async () => {
  const { google, client } = setup();
  const id = await client.createSheet();
  await client.appendSets(id, formEntry.id, formEntry.sets);
  google.sheets[0].tabs.sets.push(['typed-by-hand', 'Row', 'one', '', '']);

  expect(await client.readSetRows(id)).toEqual([
    { entry_id: 'form-1', exercise: 'Bench press', set: 1, reps: 10, weight_kg: 60 },
    { entry_id: 'form-1', exercise: 'Bench press', set: 2, reps: 8, weight_kg: 60 },
  ]);
});

test('reads no sets rows from a new sheet', async () => {
  const { client } = setup();
  const id = await client.createSheet();

  expect(await client.readSetRows(id)).toEqual([]);
});

describe('reading real numbers', () => {
  test('a locale or number format cannot drop or round a set: cells are read unformatted', async () => {
    // As a sheet in a comma-decimal locale with a "0.00 kg" format would show them.
    const google = createFakeGoogle({ recordRequests: true, formatCell: (value) => (typeof value === 'number' ? `${value.toFixed(2).replace('.', ',')} kg` : value) });
    const client = createSheetsClient(() => 'token', google.fetch);
    const id = await client.createSheet();
    await client.appendSets(id, 'form-1', [{ exercise: 'Bench press', set: 1, reps: 10, weight_kg: 62.5 }]);

    expect(await client.readSetRows(id)).toEqual([{ entry_id: 'form-1', exercise: 'Bench press', set: 1, reps: 10, weight_kg: 62.5 }]);
    const reads = google.requests.filter((r) => r.startsWith('GET') && r.includes('/values/'));
    expect(reads.every((r) => r.includes('valueRenderOption=UNFORMATTED_VALUE'))).toBe(true);
  });

  test('workouts are read unformatted too, with dates kept as text', async () => {
    const { google, client } = setup();
    const id = await client.createSheet();
    await client.appendEntry(id, entry);

    expect(await client.readEntries(id)).toEqual([entry]);
    const read = google.requests.find((r) => r.startsWith('GET') && r.includes('A2%3AD'))!;
    expect(read).toContain('valueRenderOption=UNFORMATTED_VALUE');
    expect(read).toContain('dateTimeRenderOption=FORMATTED_STRING');
  });

  test('numeric cells typed by hand are read as numbers; text that is not a number is skipped', async () => {
    const { google, client } = setup();
    const id = await client.createSheet();
    google.sheets[0].tabs.sets.push(['hand-1', 'Row', 1, 12, 40], ['hand-2', 'Row', 'one', 12, 40]);

    expect(await client.readSetRows(id)).toEqual([{ entry_id: 'hand-1', exercise: 'Row', set: 1, reps: 12, weight_kg: 40 }]);
  });
});

describe('a sheet with no sets tab', () => {
  test('gives no sets rows (it was made before version 1.1)', async () => {
    const { google, client } = setup();
    const id = oldSheet(google);

    expect(await client.readSetRows(id)).toEqual([]);
  });

  test('other errors on the sets read are not hidden', async () => {
    const { google, client } = setup();
    const id = await client.createSheet();

    google.rejectTokens = true;
    await expect(client.readSetRows(id)).rejects.toBeInstanceOf(AuthError);

    google.rejectTokens = false;
    google.failNextRead = 503;
    await expect(client.readSetRows(id)).rejects.toMatchObject({ status: 503 });
  });
});
