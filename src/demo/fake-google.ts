// Fake of the Drive and Sheets endpoints the app calls. Used by the tests and by demo mode.

export type FakeSheet = { id: string; name: string; trashed: boolean; tab: string; rows: string[][] };

type FakeResponse = { ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> };

const reply = (status: number, body: unknown = {}): FakeResponse => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});

type FakeGoogleOptions = {
  sheets?: FakeSheet[];
  // Gets the sheets as they will be after a change, before the change is made, e.g. to save them.
  // If it throws, the change is not made.
  onChange?: (sheets: FakeSheet[]) => void;
  isOnline?: () => boolean;
  // Tests set this to check which calls were made.
  recordRequests?: boolean;
};

export function createFakeGoogle({
  sheets = [],
  onChange = () => {},
  isOnline = () => true,
  recordRequests = false,
}: FakeGoogleOptions = {}) {
  const fake = {
    sheets,
    requests: [] as string[],
    rejectTokens: false,
    // After this many appends, the next fetch fails like an offline phone.
    appendsBeforeNetworkError: Infinity,
    // Store the next appended row, then fail as if the reply was lost.
    loseNextAppendResponse: false,
    // The next append fails with a server error.
    failNextAppend: false,
    appendCount: 0,
    fetch: (async (input: string, init: { method?: string; body?: string } = {}) => {
      const method = init.method ?? 'GET';
      if (recordRequests) fake.requests.push(`${method} ${input}`);
      if (!isOnline()) throw new TypeError('Network request failed');
      if (fake.rejectTokens) return reply(401);
      return handle(method, new URL(input), init.body ? JSON.parse(init.body) : undefined);
    }) as unknown as typeof fetch,
  };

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
      const tab = body.sheets[0];
      const header = tab.data[0].rowData[0].values.map((v: any) => v.userEnteredValue.stringValue);
      const sheet: FakeSheet = {
        id: `sheet-${fake.sheets.length + 1}`,
        name: body.properties.title,
        trashed: false,
        tab: tab.properties.title,
        rows: [header],
      };
      onChange([...fake.sheets, sheet]);
      fake.sheets.push(sheet);
      return reply(200, { spreadsheetId: sheet.id });
    }

    const values = /^\/v4\/spreadsheets\/([^/]+)\/values\/([^!]+)!([A-Z0-9:]+?)(:append)?$/.exec(path);
    if (values) {
      const [, id, tab, range, append] = values;
      const sheet = fake.sheets.find((s) => s.id === id);
      if (!sheet) return reply(404);
      if (sheet.tab !== tab) return reply(400);

      if (method === 'POST' && append) {
        if (fake.appendCount >= fake.appendsBeforeNetworkError) throw new TypeError('Network request failed');
        if (fake.failNextAppend) {
          fake.failNextAppend = false;
          return reply(500, { error: { message: 'Backend Error' } });
        }
        const rows = [...sheet.rows, ...body.values];
        onChange(fake.sheets.map((s) => (s === sheet ? { ...s, rows } : s)));
        sheet.rows = rows;
        fake.appendCount += 1;
        if (fake.loseNextAppendResponse) {
          fake.loseNextAppendResponse = false;
          throw new TypeError('Network request failed');
        }
        return reply(200, {});
      }

      const data = sheet.rows.slice(1).map((row) => (range.endsWith(':A') ? row.slice(0, 1) : row));
      // Like Google, leave out `values` when there are no rows.
      return reply(200, data.length ? { values: data } : {});
    }

    return reply(404);
  }

  return fake;
}
