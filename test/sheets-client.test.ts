import { makeEntry } from '../src/entry';
import { AuthError, createSheetsClient, SheetMissingError, SHEET_NAME } from '../src/sheets-client';
import { createFakeGoogle } from '../src/demo/fake-google';

const entry = makeEntry('bench 60 kilo 10 reps then 8', new Date('2026-12-11T00:42:05Z'), 'id-1');

function setup() {
  const google = createFakeGoogle({ recordRequests: true });
  const client = createSheetsClient(() => 'token', google.fetch);
  return { google, client };
}

test('creates the sheet with the workouts tab and header when none exists', async () => {
  const { google, client } = setup();

  const id = await client.findOrCreateSheet();

  expect(google.sheets).toEqual([
    { id, name: SHEET_NAME, trashed: false, tab: 'workouts', rows: [['id', 'date', 'raw_text', 'created_at']] },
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
