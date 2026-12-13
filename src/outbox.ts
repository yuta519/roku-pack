import type { ApiClient } from './api-client';
import type { Entry } from './entry';

export type KeyValueStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

export type Outbox = {
  add(entry: Entry): Promise<void>;
  list(): Promise<Entry[]>;
  send(): Promise<void>;
};

// Entries are stored on the phone first, then sent in order. The script skips an id it already has from
// the same user and writes a form entry's sets before its workouts row, so a retry never doubles or loses data.
export function createOutbox(storage: KeyValueStorage, storageKey: string, api: Pick<ApiClient, 'save'>): Outbox {
  // Runs storage changes one at a time so an add and a removal never overwrite each other.
  let lastChange: Promise<unknown> = Promise.resolve();
  function oneAtATime<T>(change: () => Promise<T>): Promise<T> {
    const run = lastChange.then(change);
    lastChange = run.catch(() => {});
    return run;
  }

  async function read(): Promise<Entry[]> {
    const raw = await storage.getItem(storageKey);
    return raw ? JSON.parse(raw) : [];
  }

  const write = (entries: Entry[]) => storage.setItem(storageKey, JSON.stringify(entries));

  async function sendAll() {
    let entries = await oneAtATime(read);
    // Loop again for entries added while sending. Stops at the first failure; the rest stay.
    while (entries.length > 0) {
      for (const entry of entries) {
        await api.save(entry);
        await oneAtATime(async () => write((await read()).filter((e) => e.id !== entry.id)));
      }
      entries = await oneAtATime(read);
    }
  }

  let sending: Promise<void> | null = null;

  return {
    add: (entry) => oneAtATime(async () => write([...(await read()), entry])),
    list: () => oneAtATime(read),
    send() {
      sending ??= sendAll().finally(() => {
        sending = null;
      });
      return sending;
    },
  };
}
