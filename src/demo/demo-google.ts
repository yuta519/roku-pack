import { isOnline } from '../connectivity';
import { createFakeGoogle, type FakeSheet } from './fake-google';

const STORAGE_KEY = 'demo.roku-pack.sheets';

type SyncStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void };

// A fake Google kept in browser storage, so demo entries survive a reload.
export function createDemoGoogle(storage: SyncStorage, online: () => boolean) {
  const sheets = readSavedSheets(storage.getItem(STORAGE_KEY));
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

// Demo data in an older shape, or broken, starts the demo fresh; it is test data only.
function readSavedSheets(saved: string | null): FakeSheet[] {
  try {
    const sheets = saved ? JSON.parse(saved) : [];
    return Array.isArray(sheets) && sheets.every((sheet) => sheet && typeof sheet.tabs === 'object') ? sheets : [];
  } catch {
    return [];
  }
}

let demoGoogle: ReturnType<typeof createDemoGoogle> | null = null;

// Made on first use, so nothing touches storage unless demo mode is on.
export function getDemoGoogle() {
  demoGoogle ??= createDemoGoogle(localStorage, isOnline);
  return demoGoogle;
}
