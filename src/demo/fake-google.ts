// Fake of the Drive and Sheets endpoints the app calls. Used by the tests and by demo mode.

// A cell as Sheets stores it with RAW input: text, or a number.
export type FakeCell = string | number;
// Rows of each tab by tab title; the first row is the header.
export type FakeSheet = { id: string; name: string; trashed: boolean; tabs: Record<string, FakeCell[][]> };

type FakeResponse = { ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> };

const reply = (status: number, body: unknown = {}): FakeResponse => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});

const headerOf = (rowData: any): string[] =>
  rowData?.[0]?.values?.map((v: any) => v.userEnteredValue.stringValue) ?? [];

type FakeGoogleOptions = {
  sheets?: FakeSheet[];
  // Gets the sheets as they will be after a change, before the change is made, e.g. to save them.
  // If it throws, the change is not made.
  onChange?: (sheets: FakeSheet[]) => void;
  isOnline?: () => boolean;
  // Tests set this to check which calls were made.
  recordRequests?: boolean;
  // How a cell looks when read formatted (the default read), e.g. a locale's "62,50 kg".
  formatCell?: (value: FakeCell) => string;
};

export function createFakeGoogle({
  sheets = [],
  onChange = () => {},
  isOnline = () => true,
  recordRequests = false,
  formatCell = String,
}: FakeGoogleOptions = {}) {
  const fake = {
    sheets,
    requests: [] as string[],
    rejectTokens: false,
    // After this many appends, the next fetch fails like an offline phone.
    appendsBeforeNetworkError: Infinity,
    // Store the next appended rows, then fail as if the reply was lost.
    loseNextAppendResponse: false,
    // The next append fails with a server error.
    failNextAppend: false,
    // The next values read fails with this status.
    failNextRead: null as number | null,
    appendCount: 0,
    fetch: (async (input: string, init: { method?: string; body?: string } = {}) => {
      const method = init.method ?? 'GET';
      if (recordRequests) fake.requests.push(`${method} ${input}`);
      if (!isOnline()) throw new TypeError('Network request failed');
      if (fake.rejectTokens) return reply(401);
      return handle(method, new URL(input), init.body ? JSON.parse(init.body) : undefined);
    }) as unknown as typeof fetch,
  };

  // Saves first, then changes the sheet in memory.
  function changeTabs(sheet: FakeSheet, tabs: Record<string, FakeCell[][]>) {
    onChange(fake.sheets.map((s) => (s === sheet ? { ...s, tabs } : s)));
    sheet.tabs = tabs;
  }

  function handle(method: string, url: URL, body: any): FakeResponse {
    const path = decodeURIComponent(url.pathname);

    if (url.host === 'www.googleapis.com' && path === '/drive/v3/files') {
      const name = /name='([^']*)'/.exec(url.searchParams.get('q') ?? '')?.[1];
      const files = fake.sheets.filter((s) => s.name === name && !s.trashed).map((s) => ({ id: s.id }));
      return reply(200, { files });
    }

    const driveFile = /^\/drive\/v3\/files\/([^/]+)$/.exec(path);
    if (url.host === 'www.googleapis.com' && driveFile) {
      const sheet = fake.sheets.find((s) => s.id === driveFile[1]);
      return sheet ? reply(200, { trashed: sheet.trashed }) : reply(404);
    }

    if (method === 'POST' && path === '/v4/spreadsheets') {
      const tabs: Record<string, FakeCell[][]> = {};
      for (const tab of body.sheets) tabs[tab.properties.title] = [headerOf(tab.data?.[0]?.rowData)];
      const sheet: FakeSheet = { id: `sheet-${fake.sheets.length + 1}`, name: body.properties.title, trashed: false, tabs };
      onChange([...fake.sheets, sheet]);
      fake.sheets.push(sheet);
      return reply(200, { spreadsheetId: sheet.id });
    }

    const spreadsheet = /^\/v4\/spreadsheets\/([^/]+?)(:batchUpdate)?$/.exec(path);
    if (spreadsheet) {
      const sheet = fake.sheets.find((s) => s.id === spreadsheet[1]);
      if (!sheet) return reply(404);
      if (!spreadsheet[2]) {
        return reply(200, { sheets: Object.keys(sheet.tabs).map((title) => ({ properties: { title } })) });
      }
      // Only what the app sends: addSheet, then updateCells writing its header.
      const [add, update] = body.requests;
      const title = add.addSheet.properties.title;
      if (sheet.tabs[title]) return reply(400, { error: { message: `A sheet named "${title}" already exists.` } });
      changeTabs(sheet, { ...sheet.tabs, [title]: [headerOf(update?.updateCells?.rows)] });
      return reply(200, {});
    }

    const values = /^\/v4\/spreadsheets\/([^/]+)\/values\/([^!]+)!([A-Z0-9:]+?)(:append)?$/.exec(path);
    if (values) {
      const [, id, tab, range, append] = values;
      const sheet = fake.sheets.find((s) => s.id === id);
      if (!sheet) return reply(404);
      const rows = sheet.tabs[tab];
      if (!rows) return reply(400, { error: { message: `Unable to parse range: ${tab}!${range}` } });

      if (method === 'POST' && append) {
        if (fake.appendCount >= fake.appendsBeforeNetworkError) throw new TypeError('Network request failed');
        if (fake.failNextAppend) {
          fake.failNextAppend = false;
          return reply(500, { error: { message: 'Backend Error' } });
        }
        const added: FakeCell[][] = body.values;
        changeTabs(sheet, { ...sheet.tabs, [tab]: [...rows, ...added] });
        fake.appendCount += 1;
        if (fake.loseNextAppendResponse) {
          fake.loseNextAppendResponse = false;
          throw new TypeError('Network request failed');
        }
        return reply(200, {});
      }

      if (fake.failNextRead !== null) {
        const status = fake.failNextRead;
        fake.failNextRead = null;
        return reply(status, { error: { message: 'Backend Error' } });
      }
      const unformatted = url.searchParams.get('valueRenderOption') === 'UNFORMATTED_VALUE';
      const data = rows
        .slice(1)
        .map((row) => (range.endsWith(':A') ? row.slice(0, 1) : row))
        .map((row) => (unformatted ? row : row.map(formatCell)));
      // Like Google, leave out `values` when there are no rows.
      return reply(200, data.length ? { values: data } : {});
    }

    return reply(404);
  }

  return fake;
}
