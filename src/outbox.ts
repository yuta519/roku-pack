import { isPermanentRejection, type ApiClient } from './api-client';
import type { Entry } from './entry';

export type KeyValueStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

// One drain belongs to one account: its token snapshot, and whether it is still the signed-in account.
export type SendSession = { idToken: string; isCurrent(): boolean };

export type Outbox = {
  add(entry: Entry): Promise<void>;
  list(): Promise<Entry[]>;
  send(session: SendSession): Promise<void>;
  // Entries the script refused for good, shown on Log as "Couldn't save".
  listFailed(): Promise<Entry[]>;
  removeFailed(id: string): Promise<void>;
};

// Entries are stored on the phone first, then sent in order. The script skips an id it already has from
// the same user and writes a form entry's sets before its workouts row, so a retry never doubles or loses data.
export function createOutbox(storage: KeyValueStorage, storageKey: string, api: Pick<ApiClient, 'save'>): Outbox {
  const failedKey = `${storageKey}.failed`;

  // Runs storage changes one at a time so an add and a removal never overwrite each other.
  let lastChange: Promise<unknown> = Promise.resolve();
  function oneAtATime<T>(change: () => Promise<T>): Promise<T> {
    const run = lastChange.then(change);
    lastChange = run.catch(() => {});
    return run;
  }

  async function read(key = storageKey): Promise<Entry[]> {
    const raw = await storage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  }

  const write = (entries: Entry[], key = storageKey) => storage.setItem(key, JSON.stringify(entries));
  const remove = (id: string) => oneAtATime(async () => write((await read()).filter((e) => e.id !== id)));

  async function sendAll(session: SendSession) {
    // The session is checked after every await: if another account signed in (or this one signed in again),
    // the drain stops, and nothing more is sent or removed. The script skips an id it already has, so an
    // entry sent but not yet removed is safe to send again later.
    let entries = await oneAtATime(() => read());
    // Loop again for entries added while sending. Stops at a failure that may pass later; the rest stay.
    while (entries.length > 0) {
      for (const entry of entries) {
        if (!session.isCurrent()) return;
        try {
          await api.save(entry, session.idToken);
        } catch (error) {
          if (!isPermanentRejection(error)) throw error;
          if (!session.isCurrent()) return;
          // Refused for good: out of the queue, so later entries are not blocked, and kept for the user.
          await oneAtATime(async () => write([...(await read(failedKey)), entry], failedKey));
        }
        if (!session.isCurrent()) return;
        await remove(entry.id);
      }
      entries = await oneAtATime(() => read());
    }
  }

  let sending: Promise<void> | null = null;

  return {
    add: (entry) => oneAtATime(async () => write([...(await read()), entry])),
    list: () => oneAtATime(() => read()),
    send(session) {
      sending ??= sendAll(session).finally(() => {
        sending = null;
      });
      return sending;
    },
    listFailed: () => oneAtATime(() => read(failedKey)),
    removeFailed: (id) => oneAtATime(async () => write((await read(failedKey)).filter((e) => e.id !== id), failedKey)),
  };
}
