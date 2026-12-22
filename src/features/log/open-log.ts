import type { SyncResult } from '@/infra/services';

// Opening Log: sync, and read the sheet whether or not the sync succeeds (a done sync has just read it).
export async function syncThenReadSheet(sync: () => Promise<SyncResult>, readSheet: () => Promise<void>) {
  if ((await sync()) !== 'done') await readSheet();
}
