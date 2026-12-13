import AsyncStorage from '@react-native-async-storage/async-storage';

import { clearAccessToken, getAccessToken } from './auth';
import { isOnline } from './connectivity';
import { getDemoGoogle } from './demo/demo-google';
import { DEMO_MODE } from './demo/demo-mode';
import { withKeyPrefix } from './demo/demo-storage';
import { createOutbox } from './outbox';
import type { Entry } from './entry';
import { AuthError, createSheetsClient, SheetMissingError, type SheetSetRow } from './sheets-client';
import { DEMO_KEY_PREFIX, SHEET_ID_KEY } from './storage-keys';


const storage = DEMO_MODE ? withKeyPrefix(AsyncStorage, DEMO_KEY_PREFIX) : AsyncStorage;

export const sheetsClient = createSheetsClient(getAccessToken, DEMO_MODE ? getDemoGoogle().fetch : undefined);
export const outbox = createOutbox(storage, sheetsClient);

export const getSheetId = () => storage.getItem(SHEET_ID_KEY);

// First sign-in: reuse the sheet this app made before, or make one.
export async function connectSheet() {
  await storage.setItem(SHEET_ID_KEY, await sheetsClient.findOrCreateSheet());
}

export async function replaceMissingSheet() {
  await storage.setItem(SHEET_ID_KEY, await sheetsClient.createSheet());
}

export type SyncResult = 'done' | 'offline' | 'needsSignIn' | 'sheetMissing' | 'failed';

export async function syncOutbox(): Promise<SyncResult> {
  if ((await outbox.list()).length === 0) return 'done';
  if (!isOnline()) return 'offline';
  const sheetId = await getSheetId();
  if (!sheetId || !getAccessToken()) return 'needsSignIn';
  try {
    await outbox.send(sheetId);
    return 'done';
  } catch (error) {
    return describeError(error);
  }
}

export function describeError(error: unknown): SyncResult {
  if (error instanceof AuthError) {
    clearAccessToken();
    return 'needsSignIn';
  }
  if (error instanceof SheetMissingError) return 'sheetMissing';
  return isOnline() ? 'failed' : 'offline';
}

// The sheet's rows for last time's numbers. Null when they cannot be read (no sheet, signed out, offline, or a
// failed read); the caller keeps what it already has, with no error shown.
export async function readSheetRows(): Promise<{ workouts: Entry[]; sets: SheetSetRow[] } | null> {
  const sheetId = await getSheetId();
  if (!sheetId || !getAccessToken() || !isOnline()) return null;
  try {
    const [workouts, sets] = await Promise.all([sheetsClient.readEntries(sheetId), sheetsClient.readSetRows(sheetId)]);
    return { workouts, sets };
  } catch {
    return null;
  }
}
