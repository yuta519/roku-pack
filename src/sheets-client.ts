import type { Entry, SetRow } from './entry';

export const SHEET_NAME = 'Roku Pack Workout Log';
export const TAB_NAME = 'workouts';
const HEADER = ['id', 'date', 'raw_text', 'created_at'];
const SETS_TAB_NAME = 'sets';
const SETS_HEADER = ['entry_id', 'exercise', 'set', 'reps', 'weight_kg'];
// Fixed internal id for the sets tab added to old sheets, so the tab and its header appear in one request.
const SETS_TAB_ID = 7_000_001;

const DRIVE_FILES = 'https://www.googleapis.com/drive/v3/files';
const SPREADSHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';

export class AuthError extends Error {}
export class SheetMissingError extends Error {}
export class GoogleApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// One row of the `sets` tab.
export type SheetSetRow = SetRow & { entry_id: string };

export type SheetsClient = {
  findOrCreateSheet(): Promise<string>;
  createSheet(): Promise<string>;
  assertSheetExists(sheetId: string): Promise<void>;
  readIds(sheetId: string): Promise<Set<string>>;
  readEntries(sheetId: string): Promise<Entry[]>;
  appendEntry(sheetId: string, entry: Entry): Promise<void>;
  ensureSetsTab(sheetId: string): Promise<void>;
  readSetEntryIds(sheetId: string): Promise<Set<string>>;
  appendSets(sheetId: string, entryId: string, sets: SetRow[]): Promise<void>;
  readSetRows(sheetId: string): Promise<SheetSetRow[]>;
};

const valuesUrl = (sheetId: string, range: string, tab = TAB_NAME) =>
  `${SPREADSHEETS}/${sheetId}/values/${encodeURIComponent(`${tab}!${range}`)}`;

const headerRow = (header: string[]) => ({ values: header.map((h) => ({ userEnteredValue: { stringValue: h } })) });

const appendQuery = ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS';
// Numbers as stored, so a locale or number format ("62,5", "62.50 kg") cannot drop or round them; dates stay text.
const readQuery = '?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING';

type Cell = string | number | boolean;
const text = (cell: Cell | undefined) => (cell === undefined ? '' : String(cell));
const number = (cell: Cell | undefined) =>
  typeof cell === 'number' ? cell : typeof cell === 'string' && cell.trim() !== '' ? Number(cell) : NaN;

export function createSheetsClient(
  getToken: () => string | null,
  // Looks up the global fetch at call time, not when the client is made.
  fetchFn: typeof fetch = (input, init) => fetch(input, init),
): SheetsClient {
  // `isSheetCall`: a 404 means the sheet itself is gone.
  async function call(url: string, init: RequestInit = {}, isSheetCall = false): Promise<any> {
    const token = getToken();
    if (!token) throw new AuthError('No access token');
    const res = await fetchFn(url, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });
    if (res.status === 401) throw new AuthError('Access token rejected');
    if (res.status === 404 && isSheetCall) throw new SheetMissingError('Sheet not found');
    if (!res.ok) throw new GoogleApiError(res.status, await res.text());
    return res.json();
  }

  async function findSheet(): Promise<string | null> {
    // With drive.file, Drive lists only files this app created.
    const q = `name='${SHEET_NAME}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`;
    const data = await call(`${DRIVE_FILES}?q=${encodeURIComponent(q)}&fields=files(id)`);
    return data.files[0]?.id ?? null;
  }

  async function createSheet(): Promise<string> {
    const data = await call(SPREADSHEETS, {
      method: 'POST',
      body: JSON.stringify({
        properties: { title: SHEET_NAME },
        sheets: [
          { properties: { title: TAB_NAME }, data: [{ rowData: [headerRow(HEADER)] }] },
          { properties: { title: SETS_TAB_NAME }, data: [{ rowData: [headerRow(SETS_HEADER)] }] },
        ],
      }),
    });
    return data.spreadsheetId;
  }

  return {
    createSheet,

    async findOrCreateSheet() {
      return (await findSheet()) ?? createSheet();
    },

    async assertSheetExists(sheetId) {
      // A deleted sheet sits in the trash, where the Sheets API still accepts writes.
      const data = await call(`${DRIVE_FILES}/${sheetId}?fields=trashed`, {}, true);
      if (data.trashed) throw new SheetMissingError('Sheet is in the trash');
    },

    async readIds(sheetId) {
      const data = await call(valuesUrl(sheetId, 'A2:A') + readQuery, {}, true);
      return new Set<string>((data.values ?? []).map((row: Cell[]) => text(row[0])));
    },

    async readEntries(sheetId) {
      const data = await call(valuesUrl(sheetId, 'A2:D') + readQuery, {}, true);
      return (data.values ?? []).map(([id, date, raw_text, created_at]: Cell[]) => ({
        id: text(id),
        date: text(date),
        raw_text: text(raw_text),
        created_at: text(created_at),
      }));
    },

    async appendEntry(sheetId, entry) {
      // RAW stores the text as typed; Google does not turn "=5x5" into a formula.
      await call(
        `${valuesUrl(sheetId, 'A:D')}${appendQuery}`,
        {
          method: 'POST',
          body: JSON.stringify({ values: [[entry.id, entry.date, entry.raw_text, entry.created_at]] }),
        },
        true,
      );
    },

    async ensureSetsTab(sheetId) {
      const data = await call(`${SPREADSHEETS}/${sheetId}?fields=sheets.properties.title`, {}, true);
      if (data.sheets.some((tab: { properties: { title: string } }) => tab.properties.title === SETS_TAB_NAME)) return;
      // Sheets made before version 1.1 have no sets tab.
      await call(
        `${SPREADSHEETS}/${sheetId}:batchUpdate`,
        {
          method: 'POST',
          body: JSON.stringify({
            requests: [
              { addSheet: { properties: { title: SETS_TAB_NAME, sheetId: SETS_TAB_ID } } },
              {
                updateCells: {
                  start: { sheetId: SETS_TAB_ID, rowIndex: 0, columnIndex: 0 },
                  rows: [headerRow(SETS_HEADER)],
                  fields: 'userEnteredValue',
                },
              },
            ],
          }),
        },
        true,
      );
    },

    async readSetEntryIds(sheetId) {
      const data = await call(valuesUrl(sheetId, 'A2:A', SETS_TAB_NAME) + readQuery, {}, true);
      return new Set<string>((data.values ?? []).map((row: Cell[]) => text(row[0])));
    },

    async readSetRows(sheetId) {
      let data;
      try {
        data = await call(valuesUrl(sheetId, 'A2:E', SETS_TAB_NAME) + readQuery, {}, true);
      } catch (error) {
        // A sheet made before version 1.1 has no sets tab, so it has no form data. Other errors are not hidden.
        if (error instanceof GoogleApiError && error.status === 400 && /Unable to parse range/i.test(error.message)) return [];
        throw error;
      }
      const rows: SheetSetRow[] = [];
      for (const [entry_id, exercise, set, reps, weight_kg] of (data.values ?? []) as Cell[][]) {
        const numbers = [set, reps, weight_kg].map(number);
        // Skip rows edited by hand into something that is not a set.
        if (!text(entry_id) || numbers.some((n) => !Number.isFinite(n))) continue;
        rows.push({ entry_id: text(entry_id), exercise: text(exercise), set: numbers[0], reps: numbers[1], weight_kg: numbers[2] });
      }
      return rows;
    },

    async appendSets(sheetId, entryId, sets) {
      await call(
        `${valuesUrl(sheetId, 'A:E', SETS_TAB_NAME)}${appendQuery}`,
        {
          method: 'POST',
          body: JSON.stringify({ values: sets.map((s) => [entryId, s.exercise, s.set, s.reps, s.weight_kg]) }),
        },
        true,
      );
    },
  };
}
