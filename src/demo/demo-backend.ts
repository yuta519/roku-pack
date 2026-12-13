import { isOnline } from '../connectivity';
import { makeEntry } from '../entry';
import { DEMO_CLIENT_ID, DEMO_OTHER_USER, DEMO_USER } from './demo-identity';
import { createFakeCache, createFakeDb, createFakeLock, fakeSha256Hex, type FakeCell } from './fake-backend';

// Demo mode's backend: the real Apps Script logic (backend/Code.js) on a fake spreadsheet kept in browser storage.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const backend: { handleRequest(body: unknown, deps: unknown): Record<string, unknown> } = require('../../backend/Code.js');

const STORAGE_KEY = 'demo.roku-pack.db';
// Canonical UUIDs, as the backend requires.
const SEED_IDS = {
  kai1: 'd3e0a7c2-6f1b-4c8e-9a52-1b7f3e9d0a01',
  kai2: 'd3e0a7c2-6f1b-4c8e-9a52-1b7f3e9d0a02',
  mio1: 'd3e0a7c2-6f1b-4c8e-9a52-1b7f3e9d0a03',
};
const FRIENDS = [
  { email: 'kai.demo@example.com', name: 'Kai (demo)', sub: 'demo-sub-kai' },
  { email: 'mio.demo@example.com', name: 'Mio (demo)', sub: 'demo-sub-mio' },
];

type SyncStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void };
type Tabs = Record<string, FakeCell[][]>;

// Clearly fake friends with a few posts, so the feed has something in it.
function seed(nowMs: number): Tabs {
  const hoursAgo = (h: number) => new Date(nowMs - h * 3_600_000);
  const post = (friend: (typeof FRIENDS)[number], rawText: string, at: Date, id: string) => {
    const e = makeEntry(rawText, at, id);
    return [e.id, friend.email, e.date, e.raw_text, e.created_at, friend.sub];
  };
  return {
    members: [
      ['email', 'display_name', 'joined_at', 'google_sub'],
      [DEMO_USER.email, DEMO_USER.name, '2026-12-01', ''],
      [DEMO_OTHER_USER.email, DEMO_OTHER_USER.name, '2026-12-01', ''],
      ...FRIENDS.map((f) => [f.email, f.name, '2026-12-01', f.sub]),
    ],
    workouts: [
      ['id', 'user_email', 'date', 'raw_text', 'created_at', 'user_sub'],
      post(FRIENDS[0], 'Pull-up: 10×0kg, 8×0kg\nRow: 10×40kg', hoursAgo(26), SEED_IDS.kai2),
      post(FRIENDS[1], 'ベンチ60キロ10回\n懸垂 12回 3セット', hoursAgo(3), SEED_IDS.mio1),
      post(FRIENDS[0], 'Bench press: 10×62.5kg, 8×62.5kg\nSquat: 8×80kg, 8×80kg, 6×85kg', hoursAgo(1), SEED_IDS.kai1),
    ],
    sets: [
      ['entry_id', 'exercise', 'set', 'reps', 'weight_kg'],
      [SEED_IDS.kai1, 'Bench press', 1, 10, 62.5],
      [SEED_IDS.kai1, 'Bench press', 2, 8, 62.5],
      [SEED_IDS.kai1, 'Squat', 1, 8, 80],
      [SEED_IDS.kai1, 'Squat', 2, 8, 80],
      [SEED_IDS.kai1, 'Squat', 3, 6, 85],
      [SEED_IDS.kai2, 'Pull-up', 1, 10, 0],
      [SEED_IDS.kai2, 'Pull-up', 2, 8, 0],
      [SEED_IDS.kai2, 'Row', 1, 10, 40],
    ],
  };
}

function readStore(saved: string | null): Tabs | null {
  try {
    const tabs = saved ? JSON.parse(saved) : null;
    // Demo data from before the google_sub / user_sub columns, or without the second demo account, starts fresh.
    const current =
      tabs?.members?.[0]?.length === 4 &&
      tabs.members.some((row: FakeCell[]) => row[0] === DEMO_OTHER_USER.email) &&
      tabs.workouts?.[0]?.length === 6 &&
      Array.isArray(tabs.sets);
    return current ? tabs : null;
  } catch {
    return null;
  }
}

const decodeBase64Url = (text: string) => decodeURIComponent(escape(atob(text.replace(/-/g, '+').replace(/_/g, '/'))));

// Google's tokeninfo for demo tokens only: "demo.<payload>.<signature>".
function demoTokenInfo(idToken: string) {
  const payload = idToken.startsWith('demo.') ? idToken.split('.')[1] : '';
  try {
    const claims = JSON.parse(decodeBase64Url(payload));
    return { status: 200, body: JSON.stringify({ ...claims, exp: String(claims.exp) }) };
  } catch {
    return { status: 400, body: JSON.stringify({ error: 'invalid_token' }) };
  }
}

export function createDemoBackend(storage: SyncStorage, online: () => boolean, nowMs: () => number) {
  const tabs = readStore(storage.getItem(STORAGE_KEY)) ?? seed(nowMs());
  const db = createFakeDb(tabs, (next) => storage.setItem(STORAGE_KEY, JSON.stringify(next)));
  storage.setItem(STORAGE_KEY, JSON.stringify(db.tabs));
  const deps = {
    clientId: DEMO_CLIENT_ID,
    nowMs,
    fetchTokenInfo: demoTokenInfo,
    sha256Hex: fakeSha256Hex,
    decodeBase64Url,
    flush: () => db.flush(),
    cache: createFakeCache(),
    lock: createFakeLock(),
    db,
  };
  let failNextSave = false;

  const reply = (result: unknown) => ({ ok: true, status: 200, json: async () => result });

  return {
    fetch: (async (_url: string, init: { body: string }) => {
      if (!online()) throw new TypeError('Failed to fetch');
      const body = JSON.parse(init.body);
      if (failNextSave && body.action === 'save') {
        failNextSave = false;
        return reply({ ok: false, error: 'server_error' });
      }
      return reply(backend.handleRequest(body, deps));
    }) as unknown as typeof fetch,

    failNextSend() {
      failNextSave = true;
    },

    // As if the owner removed (or added back) the demo user in `members`.
    setMember(member: boolean) {
      const others = db.tabs.members.filter((row) => row[0] !== DEMO_USER.email);
      const members = member ? [...others, [DEMO_USER.email, DEMO_USER.name, '2026-12-01', '']] : others;
      db.tabs = { ...db.tabs, members };
      storage.setItem(STORAGE_KEY, JSON.stringify(db.tabs));
    },

    isMember: () => db.tabs.members.some((row) => row[0] === DEMO_USER.email),
  };
}

let demoBackend: ReturnType<typeof createDemoBackend> | null = null;

// Made on first use, so nothing touches storage unless demo mode is on.
export function getDemoBackend() {
  demoBackend ??= createDemoBackend(localStorage, isOnline, () => Date.now());
  return demoBackend;
}
