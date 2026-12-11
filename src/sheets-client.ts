import type { Entry } from './entry';

export const SHEET_NAME = 'Roku Pack Workout Log';
export const TAB_NAME = 'workouts';
const HEADER = ['id', 'date', 'raw_text', 'created_at'];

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

export type SheetsClient = {
  findOrCreateSheet(): Promise<string>;
  createSheet(): Promise<string>;
  assertSheetExists(sheetId: string): Promise<void>;
  readIds(sheetId: string): Promise<Set<string>>;
  readEntries(sheetId: string): Promise<Entry[]>;
  appendEntry(sheetId: string, entry: Entry): Promise<void>;
};

const valuesUrl = (sheetId: string, range: string) =>
  `${SPREADSHEETS}/${sheetId}/values/${encodeURIComponent(`${TAB_NAME}!${range}`)}`;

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
    const headerRow = { values: HEADER.map((h) => ({ userEnteredValue: { stringValue: h } })) };
    const data = await call(SPREADSHEETS, {
      method: 'POST',
      body: JSON.stringify({
        properties: { title: SHEET_NAME },
        sheets: [{ properties: { title: TAB_NAME }, data: [{ rowData: [headerRow] }] }],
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
      const data = await call(valuesUrl(sheetId, 'A2:A'), {}, true);
      return new Set<string>((data.values ?? []).map((row: string[]) => row[0]));
    },

    async readEntries(sheetId) {
      const data = await call(valuesUrl(sheetId, 'A2:D'), {}, true);
      return (data.values ?? []).map(([id = '', date = '', raw_text = '', created_at = '']: string[]) => ({
        id,
        date,
        raw_text,
        created_at,
      }));
    },

    async appendEntry(sheetId, entry) {
      // RAW stores the text as typed; Google does not turn "=5x5" into a formula.
      await call(
        `${valuesUrl(sheetId, 'A:D')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
        {
          method: 'POST',
          body: JSON.stringify({ values: [[entry.id, entry.date, entry.raw_text, entry.created_at]] }),
        },
        true,
      );
    },
  };
}
