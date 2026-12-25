// Fakes for the Google services the Apps Script backend uses. Used by the tests and by demo mode.

export type FakeCell = string | number;

type Tabs = Record<string, FakeCell[][]>;

// A spreadsheet: tabs of rows, the first row of each tab is its header.
// Like Sheets, a leading "'" marks a text cell and is not stored; any other string starting with
// = + - @ would be taken as a formula, so the fake records it in `formulas` for tests to catch.
export function createFakeDb(tabs: Tabs = {}, onChange: (tabs: Tabs) => void = () => {}) {
  const db = {
    tabs,
    formulas: [] as string[],
    // Rows each tab's grid has, header included; Sheets refuses writes past it. New tabs get 1000, as in Sheets.
    maxRows: {} as Record<string, number>,
    lastRow: (tab: string) => (db.tabs[tab] ?? []).length,
    maxRowsOf: (tab: string) => db.maxRows[tab] ?? 1000,
    addRows(tab: string, count: number) {
      db.maxRows[tab] = db.maxRowsOf(tab) + count;
    },
    // The first row, or null if there is no such tab.
    readHeader(tab: string): FakeCell[] | null {
      return db.tabs[tab]?.[0] ?? null;
    },
    readRows(tab: string): FakeCell[][] {
      return (db.tabs[tab] ?? []).slice(1).map((row) => [...row]);
    },
    appendRows(tab: string, rows: FakeCell[][]) {
      if (db.lastRow(tab) + rows.length > db.maxRowsOf(tab)) throw new Error(`Range is out of the grid of ${tab}`);
      const stored = rows.map((row) =>
        row.map((cell) => {
          if (typeof cell !== 'string') return cell;
          if (cell.startsWith("'")) return cell.slice(1);
          if (/^[=+\-@]/.test(cell)) db.formulas.push(cell);
          return cell;
        }),
      );
      const next = { ...db.tabs, [tab]: [...(db.tabs[tab] ?? []), ...stored] };
      // Saved first; if saving throws, nothing changes.
      onChange(next);
      db.tabs = next;
    },
    flushes: 0,
    flush() {
      db.flushes += 1;
    },
    // Removes data rows (not the header) that match.
    deleteRows(tab: string, matches: (row: FakeCell[]) => boolean) {
      const rows = db.tabs[tab];
      if (!rows) return;
      const next = { ...db.tabs, [tab]: [rows[0], ...rows.slice(1).filter((row) => !matches(row))] };
      onChange(next);
      db.tabs = next;
    },
    // One cell of a data row: row 0 is the first row under the header.
    setCell(tab: string, row: number, column: number, value: FakeCell) {
      const cell = typeof value === 'string' && value.startsWith("'") ? value.slice(1) : value;
      const rows = db.tabs[tab].map((r, i) => (i === row + 1 ? Object.assign([...r], { [column]: cell }) : r));
      const next = { ...db.tabs, [tab]: rows };
      onChange(next);
      db.tabs = next;
    },
    ensureTab(tab: string, header: string[]) {
      // Like the real one: creates the tab, or rewrites its header (appended columns).
      const rows = db.tabs[tab] ?? [];
      const next = { ...db.tabs, [tab]: [header, ...rows.slice(1)] };
      onChange(next);
      db.tabs = next;
    },
  };
  return db;
}

export type FakeDb = ReturnType<typeof createFakeDb>;

// Google's tokeninfo endpoint: valid tokens map to their claims; anything else is a 400.
export function createFakeTokenInfo(claimsByToken: Record<string, Record<string, unknown>> = {}) {
  const fake = {
    claimsByToken,
    calls: 0,
    fetchTokenInfo(token: string) {
      fake.calls += 1;
      const claims = fake.claimsByToken[token];
      return claims
        ? { status: 200, body: JSON.stringify(claims) }
        : { status: 400, body: JSON.stringify({ error: 'invalid_token' }) };
    },
  };
  return fake;
}

export function createFakeCache() {
  const entries = new Map<string, string>();
  return {
    entries,
    get: (key: string) => entries.get(key) ?? null,
    put: (key: string, value: string) => void entries.set(key, value),
    remove: (key: string) => void entries.delete(key),
  };
}

export function createFakeLock() {
  const lock = {
    held: false,
    uses: 0,
    withLock<T>(fn: () => T): T {
      lock.uses += 1;
      lock.held = true;
      try {
        return fn();
      } finally {
        lock.held = false;
      }
    },
  };
  return lock;
}

// Not a real hash; tests only need a stable key that is not the token itself.
export const fakeSha256Hex = (text: string) => {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `hash-${h.toString(16)}-${text.length}`;
};
