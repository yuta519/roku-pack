import { isOnline } from '../connectivity';
import { DEMO_KEY_PREFIX, SHEET_ID_KEY } from '../storage-keys';
import { createFakeGoogle, type FakeSheet } from './fake-google';

const STORAGE_KEY = `${DEMO_KEY_PREFIX}roku-pack.sheets`;

type SyncStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void };

// A fake Google kept in browser storage, so demo entries survive a reload.
export function createDemoGoogle(storage: SyncStorage, online: () => boolean) {
  const saved = storage.getItem(STORAGE_KEY);
  let sheets = readSavedSheets(saved);
  if (!sheets) {
    // The stored sheet id points at a sheet that is gone, so Sign in sets up a new one. Queued notes stay.
    if (saved !== null) storage.removeItem(DEMO_KEY_PREFIX + SHEET_ID_KEY);
    sheets = [];
  }
  const save = (next: FakeSheet[]) => storage.setItem(STORAGE_KEY, JSON.stringify(next));
  const fake = createFakeGoogle({ sheets, onChange: save, isOnline: online });

  return {
    fetch: fake.fetch,
    deleteSheets() {
      // Save first, so a failed save leaves the sheets as they were.
      save(fake.sheets.map((sheet) => ({ ...sheet, trashed: true })));
      for (const sheet of fake.sheets) sheet.trashed = true;
    },
    failNextSend() {
      fake.failNextAppend = true;
    },
  };
}

// Null for demo data in an older shape, broken, or missing; the demo then starts fresh (test data only).
function readSavedSheets(saved: string | null): FakeSheet[] | null {
  try {
    const sheets = saved ? JSON.parse(saved) : null;
    return Array.isArray(sheets) && sheets.every((sheet) => sheet && typeof sheet.tabs === 'object') ? sheets : null;
  } catch {
    return null;
  }
}

let demoGoogle: ReturnType<typeof createDemoGoogle> | null = null;

// Made on first use, so nothing touches storage unless demo mode is on.
export function getDemoGoogle() {
  demoGoogle ??= createDemoGoogle(localStorage, isOnline);
  return demoGoogle;
}
