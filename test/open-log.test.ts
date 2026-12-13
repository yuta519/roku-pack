import { syncThenReadSheet } from '../src/log/open-log';
import type { SyncResult } from '../src/services';

test.each<[SyncResult, number]>([
  ['done', 0],
  ['failed', 1],
  ['offline', 1],
  ['needsSignIn', 1],
  ['sheetMissing', 1],
])('on open, a sync that ends "%s" is followed by %i extra sheet read', async (result, extraReads) => {
  const sync = jest.fn(async () => result);
  const readSheet = jest.fn(async () => {});

  await syncThenReadSheet(sync, readSheet);

  expect(sync).toHaveBeenCalledTimes(1);
  // A done sync has already read the sheet itself.
  expect(readSheet).toHaveBeenCalledTimes(extraReads);
});
