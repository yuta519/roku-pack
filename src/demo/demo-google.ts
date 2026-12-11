import { isOnline } from '../connectivity';
import { createFakeGoogle, type FakeSheet } from './fake-google';

const STORAGE_KEY = 'roku-pack.demo.sheets';

type SyncStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void };

// A fake Google kept in browser storage, so demo entries survive a reload.
export function createDemoGoogle(storage: SyncStorage, isOnline: () => boolean) {
  const saved = storage.getItem(STORAGE_KEY);
  const sheets: FakeSheet[] = saved ? JSON.parse(saved) : [];
  const save = () => storage.setItem(STORAGE_KEY, JSON.stringify(fake.sheets));
  const fake = createFakeGoogle({ sheets, onChange: save, isOnline });

  return {
    fetch: fake.fetch,
    deleteSheets() {
      for (const sheet of fake.sheets) sheet.trashed = true;
      save();
    },
    failNextCall() {
      fake.failNextCall = true;
    },
  };
}

let demoGoogle: ReturnType<typeof createDemoGoogle> | null = null;

// Made on first use, so nothing touches storage unless demo mode is on.
export function getDemoGoogle() {
  demoGoogle ??= createDemoGoogle(localStorage, isOnline);
  return demoGoogle;
}
