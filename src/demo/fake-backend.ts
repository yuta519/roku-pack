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
    readRows(tab: string): FakeCell[][] {
      return (db.tabs[tab] ?? []).slice(1).map((row) => [...row]);
    },
    appendRows(tab: string, rows: FakeCell[][]) {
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
    ensureTab(tab: string, header: string[]) {
      if (db.tabs[tab]) return;
      const next = { ...db.tabs, [tab]: [header] };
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
