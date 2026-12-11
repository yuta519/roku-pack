import type { Entry } from './entry';
import type { SheetsClient } from './sheets-client';

export type KeyValueStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

export type Outbox = {
  add(entry: Entry): Promise<void>;
  list(): Promise<Entry[]>;
  send(sheetId: string): Promise<void>;
};

const STORAGE_KEY = 'roku-pack.outbox';

export function createOutbox(
  storage: KeyValueStorage,
  client: Pick<
    SheetsClient,
    'assertSheetExists' | 'readIds' | 'appendEntry' | 'ensureSetsTab' | 'readSetEntryIds' | 'appendSets'
  >,
): Outbox {
  // Runs storage changes one at a time so an add and a removal never overwrite each other.
  let lastChange: Promise<unknown> = Promise.resolve();
  function oneAtATime<T>(change: () => Promise<T>): Promise<T> {
    const run = lastChange.then(change);
    lastChange = run.catch(() => {});
    return run;
  }

  async function read(): Promise<Entry[]> {
    const raw = await storage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  }

  const write = (entries: Entry[]) => storage.setItem(STORAGE_KEY, JSON.stringify(entries));

  async function sendAll(sheetId: string) {
    let entries = await oneAtATime(read);
    if (entries.length === 0) return;

    await client.assertSheetExists(sheetId);
    // An entry already in the sheet was sent before, but its reply was lost.
    const idsInSheet = await client.readIds(sheetId);
    // Read only once a form entry needs it.
    let idsWithSets: Set<string> | null = null;

    // A form entry's sets go first and its workouts row last, so the workouts row means "fully saved".
    // Sets already there (from a send whose workouts append failed) are not added again.
    async function sendSets(entry: Entry) {
      if (!idsWithSets) {
        await client.ensureSetsTab(sheetId);
        idsWithSets = await client.readSetEntryIds(sheetId);
      }
      if (idsWithSets.has(entry.id)) return;
      await client.appendSets(sheetId, entry.id, entry.sets!);
      idsWithSets.add(entry.id);
    }

    // Loop again for entries added while sending.
    while (entries.length > 0) {
      for (const entry of entries) {
        if (!idsInSheet.has(entry.id)) {
          if (entry.sets?.length) await sendSets(entry);
          await client.appendEntry(sheetId, entry);
          idsInSheet.add(entry.id);
        }
        await oneAtATime(async () => write((await read()).filter((e) => e.id !== entry.id)));
      }
      entries = await oneAtATime(read);
    }
  }

  let sending: Promise<void> | null = null;

  return {
    add: (entry) => oneAtATime(async () => write([...(await read()), entry])),
    list: () => oneAtATime(read),
    send(sheetId) {
      sending ??= sendAll(sheetId).finally(() => {
        sending = null;
      });
      return sending;
    },
  };
}
