import { createDemoGoogle } from '../src/demo/demo-google';
import { makeEntry } from '../src/entry';
import { createSheetsClient, GoogleApiError, SheetMissingError } from '../src/sheets-client';

const entry = makeEntry('squat 80 5x5', new Date('2026-12-11T00:42:05Z'), 'id-1');

function setup() {
  const data = new Map<string, string>();
  const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) };
  let online = true;
  const open = () => {
    const google = createDemoGoogle(storage, () => online);
    return { google, client: createSheetsClient(() => 'demo-token', google.fetch) };
  };
  return { open, goOffline: () => (online = false), goOnline: () => (online = true) };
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

test('fail next send makes only the next call fail with a Google error', async () => {
  const { open } = setup();
  const { google, client } = open();
  const sheetId = await client.createSheet();

  google.failNextCall();

  await expect(client.appendEntry(sheetId, entry)).rejects.toBeInstanceOf(GoogleApiError);
  await client.appendEntry(sheetId, entry);
  expect(await client.readIds(sheetId)).toEqual(new Set(['id-1']));
});
