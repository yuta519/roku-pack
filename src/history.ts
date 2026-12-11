import type { Entry } from './entry';

export type HistoryItem = Entry & { waiting: boolean };

// Users may sort or insert rows in the sheet, so order by time, not row order.
// A row with no readable time (e.g. typed in by hand) goes last.
function newestFirst(entries: Entry[]): Entry[] {
  const time = (e: Entry) => Date.parse(e.created_at) || -Infinity;
  return [...entries].sort((a, b) => time(b) - time(a));
}

export function buildHistory(waiting: Entry[], sheetRows: Entry[]): HistoryItem[] {
  const waitingIds = new Set(waiting.map((e) => e.id));
  return [
    ...newestFirst(waiting).map((e) => ({ ...e, waiting: true })),
    ...newestFirst(sheetRows.filter((e) => !waitingIds.has(e.id))).map((e) => ({ ...e, waiting: false })),
  ];
}
