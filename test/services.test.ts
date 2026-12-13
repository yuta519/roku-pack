import AsyncStorage from '@react-native-async-storage/async-storage';

import { clearAccessToken, getAccessToken } from '../src/auth';
import { isOnline } from '../src/connectivity';
import { makeEntry } from '../src/entry';
import { describeError, outbox, readSheetRows, replaceMissingSheet, syncOutbox } from '../src/services';
import { AuthError, SheetMissingError } from '../src/sheets-client';
import { createFakeGoogle } from '../src/demo/fake-google';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../src/auth', () => ({ getAccessToken: jest.fn(), clearAccessToken: jest.fn() }));
jest.mock('../src/connectivity', () => ({ isOnline: jest.fn() }));

const SHEET_ID_KEY = 'roku-pack.sheetId';
let google: ReturnType<typeof createFakeGoogle>;

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(getAccessToken).mockReturnValue('token');
  jest.mocked(clearAccessToken).mockClear();
  jest.mocked(isOnline).mockReturnValue(true);
  google = createFakeGoogle({ recordRequests: true });
  globalThis.fetch = google.fetch;
});

async function sheetWithOneWaitingEntry() {
  await replaceMissingSheet();
  await outbox.add(makeEntry('squat 80 5x5', new Date('2026-12-10T12:00:00Z'), 'id-1'));
}

describe('describeError', () => {
  test('a rejected token means sign in again, and clears the token', () => {
    expect(describeError(new AuthError())).toBe('needsSignIn');
    expect(clearAccessToken).toHaveBeenCalled();
  });

  test('a missing sheet means sheetMissing', () => {
    expect(describeError(new SheetMissingError())).toBe('sheetMissing');
  });

  test('anything else is failed when online, offline when not', () => {
    expect(describeError(new TypeError('Network request failed'))).toBe('failed');
    jest.mocked(isOnline).mockReturnValue(false);
    expect(describeError(new TypeError('Network request failed'))).toBe('offline');
  });
});

describe('syncOutbox', () => {
  test('is done, with no Google calls, when nothing is waiting', async () => {
    expect(await syncOutbox()).toBe('done');
    expect(google.requests).toEqual([]);
  });

  test('sends waiting entries to the stored sheet', async () => {
    await sheetWithOneWaitingEntry();

    expect(await syncOutbox()).toBe('done');
    expect(google.sheets[0].tabs.workouts.slice(1).map((r) => r[0])).toEqual(['id-1']);
    expect(await outbox.list()).toEqual([]);
  });

  test('stores the new sheet id before anything is sent', async () => {
    await replaceMissingSheet();

    expect(await AsyncStorage.getItem(SHEET_ID_KEY)).toBe(google.sheets[0].id);
  });

  test('waits, with no Google calls, when offline', async () => {
    await sheetWithOneWaitingEntry();
    jest.mocked(isOnline).mockReturnValue(false);
    google.requests.length = 0;

    expect(await syncOutbox()).toBe('offline');
    expect(google.requests).toEqual([]);
    expect(await outbox.list()).toHaveLength(1);
  });

  test('needs sign-in when there is no token or no sheet id', async () => {
    await sheetWithOneWaitingEntry();
    jest.mocked(getAccessToken).mockReturnValue(null);
    expect(await syncOutbox()).toBe('needsSignIn');

    jest.mocked(getAccessToken).mockReturnValue('token');
    await AsyncStorage.removeItem(SHEET_ID_KEY);
    expect(await syncOutbox()).toBe('needsSignIn');
  });

  test('needs sign-in when Google rejects the token', async () => {
    await sheetWithOneWaitingEntry();
    google.rejectTokens = true;

    expect(await syncOutbox()).toBe('needsSignIn');
    expect(clearAccessToken).toHaveBeenCalled();
    expect(await outbox.list()).toHaveLength(1);
  });

  test('reports a missing sheet and keeps the entry', async () => {
    await sheetWithOneWaitingEntry();
    google.sheets[0].trashed = true;

    expect(await syncOutbox()).toBe('sheetMissing');
    expect(await outbox.list()).toHaveLength(1);
  });

  test('reports failed when a send fails while online', async () => {
    await sheetWithOneWaitingEntry();
    google.appendsBeforeNetworkError = 0;

    expect(await syncOutbox()).toBe('failed');
    expect(await outbox.list()).toHaveLength(1);
  });
});

describe('readSheetRows', () => {
  test('reads the workouts and sets rows of the stored sheet', async () => {
    await replaceMissingSheet();
    const id = google.sheets[0].id;
    google.sheets[0].tabs.workouts.push(['e1', '2026-12-08', 'Squat: 5×100kg', '2026-12-08T18:00:00-05:00']);
    google.sheets[0].tabs.sets.push(['e1', 'Squat', '1', '5', '100']);

    expect(await readSheetRows()).toEqual({
      workouts: [{ id: 'e1', date: '2026-12-08', raw_text: 'Squat: 5×100kg', created_at: '2026-12-08T18:00:00-05:00' }],
      sets: [{ entry_id: 'e1', exercise: 'Squat', set: 1, reps: 5, weight_kg: 100 }],
    });
    expect(id).toBe('sheet-1');
  });

  test('gives null, with no error, when it cannot read: no sheet, signed out, offline, or a failed read', async () => {
    expect(await readSheetRows()).toBeNull();

    await replaceMissingSheet();
    jest.mocked(getAccessToken).mockReturnValue(null);
    expect(await readSheetRows()).toBeNull();

    jest.mocked(getAccessToken).mockReturnValue('token');
    jest.mocked(isOnline).mockReturnValue(false);
    google.requests.length = 0;
    expect(await readSheetRows()).toBeNull();
    expect(google.requests).toEqual([]);

    jest.mocked(isOnline).mockReturnValue(true);
    google.rejectTokens = true;
    expect(await readSheetRows()).toBeNull();
  });
});
