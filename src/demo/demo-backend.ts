import { randomUUID } from 'expo-crypto';

import { isOnline } from '../connectivity';
import { localDate, localTimestamp } from '../time';
import { DEMO_CLIENT_ID, DEMO_OTHER_USER, DEMO_USER } from './demo-identity';
import { createFakeCache, createFakeDb, createFakeLock, fakeSha256Hex, type FakeCell } from './fake-backend';

// Demo mode's backend: the real Apps Script logic (backend/Code.js) on a fake spreadsheet kept in browser storage.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const backend: { handleRequest(body: unknown, deps: unknown): Record<string, unknown>; TABS: Record<string, string[]> } = require('../../backend/Code.js');

const STORAGE_KEY = 'demo.roku-pack.db';
// Canonical UUIDs, as the backend requires.
const id = (n: number) => `d3e0a7c2-6f1b-4c8e-9a52-1b7f3e9d${String(n).padStart(4, '0')}`;
const EXERCISES: [string, string, string, string][] = [
  [id(1), 'chest', 'Bench press', 'ベンチプレス'],
  [id(2), 'chest', 'Incline dumbbell press', 'インクラインダンベルプレス'],
  [id(3), 'back', 'Pull-up', '懸垂'],
  [id(4), 'back', 'Barbell row', 'バーベルロー'],
  [id(5), 'back', 'Lat pulldown', 'ラットプルダウン'],
  [id(6), 'legs', 'Squat', 'スクワット'],
  [id(7), 'legs', 'Romanian deadlift', 'ルーマニアンデッドリフト'],
  [id(8), 'shoulders', 'Overhead press', 'ショルダープレス'],
  [id(9), 'arms', 'Biceps curl', 'アームカール'],
  [id(10), 'core', 'Hanging leg raise', 'ハンギングレッグレイズ'],
];
const [BENCH, , PULL_UP, ROW, , SQUAT] = EXERCISES.map(([exerciseId]) => exerciseId);
const FRIENDS = [
  { userId: id(9001), email: 'kai.demo@example.com', name: 'Kai (demo)', sub: 'demo-sub-kai' },
  { userId: id(9002), email: 'mio.demo@example.com', name: 'Mio (demo)', sub: 'demo-sub-mio' },
];
// The demo user's row, with a fixed user_id so "Add me back" keeps their Workouts.
const demoYouRow = (): FakeCell[] => [id(9003), DEMO_USER.email, DEMO_USER.name, '', '2026-12-01'];

type SyncStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void };
type Tabs = Record<string, FakeCell[][]>;

// Clearly fake friends with a few finished Workouts, so Activity has something in it.
function seed(nowMs: number): Tabs {
  const at = (hoursAgo: number) => new Date(nowMs - hoursAgo * 3_600_000);
  const workouts: FakeCell[][] = [];
  const sets: FakeCell[][] = [];
  const notes: FakeCell[][] = [];
  let n = 100;
  const add = (userId: string, workoutId: string, startHoursAgo: number, minutes: number, workoutSets: [string, number, number][], voice: string[]) => {
    const start = at(startHoursAgo);
    workouts.push([workoutId, userId, localTimestamp(start), localTimestamp(new Date(start.getTime() + minutes * 60_000)), localDate(start)]);
    workoutSets.forEach(([exerciseId, reps, kg], i) => sets.push([id(n++), workoutId, exerciseId, i + 1, reps, kg]));
    voice.forEach((text, i) => notes.push([id(n++), workoutId, text, localTimestamp(new Date(start.getTime() + (i + 1) * 10 * 60_000))]));
  };
  add(FRIENDS[0].userId, id(50), 2, 72, [[BENCH, 10, 62.5], [BENCH, 8, 62.5], [SQUAT, 8, 80], [SQUAT, 8, 80], [SQUAT, 6, 85]], ['Felt strong today']);
  add(FRIENDS[1].userId, id(51), 5, 45, [[PULL_UP, 12, 0], [PULL_UP, 10, 0]], ['ベンチ60キロ10回', '懸垂 12回 3セット']);
  add(FRIENDS[0].userId, id(52), 28, 60, [[PULL_UP, 10, 0], [PULL_UP, 8, 0], [ROW, 10, 40]], []);
  return {
    members: [
      backend.TABS.members,
      demoYouRow(),
      [id(9004), DEMO_OTHER_USER.email, DEMO_OTHER_USER.name, '', '2026-12-01'],
      ...FRIENDS.map((f) => [f.userId, f.email, f.name, f.sub, '2026-12-01']),
    ],
    exercises: [backend.TABS.exercises, ...EXERCISES.map(([exerciseId, category, name, nameJa]) => [exerciseId, category, name, id(9001), '2026-12-01T00:00:00.000Z', nameJa])],
    workouts: [backend.TABS.workouts, ...workouts],
    sets: [backend.TABS.sets, ...sets],
    voice_notes: [backend.TABS.voice_notes, ...notes],
  };
}

// Demo data from an earlier version (other tabs or headers) starts fresh.
function readStore(saved: string | null): Tabs | null {
  try {
    const tabs = saved ? JSON.parse(saved) : null;
    const current =
      Object.entries(backend.TABS).every(([tab, header]) => JSON.stringify(tabs?.[tab]?.[0]) === JSON.stringify(header)) &&
      // Demo user ids from before they had to be canonical.
      tabs.members.slice(1).every((row: FakeCell[]) => /^[0-9a-f-]{36}$/.test(String(row[0])));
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

const isDemoYou = (row: FakeCell[]) => row[1] === DEMO_USER.email;

export function createDemoBackend(storage: SyncStorage, online: () => boolean, nowMs: () => number) {
  const tabs = readStore(storage.getItem(STORAGE_KEY)) ?? seed(nowMs());
  const db = createFakeDb(tabs, (next) => storage.setItem(STORAGE_KEY, JSON.stringify(next)));
  storage.setItem(STORAGE_KEY, JSON.stringify(db.tabs));
  const deps = {
    clientId: DEMO_CLIENT_ID,
    nowMs,
    newId: () => randomUUID(),
    fetchTokenInfo: demoTokenInfo,
    sha256Hex: fakeSha256Hex,
    decodeBase64Url,
    flush: () => db.flush(),
    cache: createFakeCache(),
    lock: createFakeLock(),
    db,
  };
  let failNextSend = false;

  const reply = (result: unknown) => ({ ok: true, status: 200, json: async () => result });

  return {
    fetch: (async (_url: string, init: { body: string }) => {
      if (!online()) throw new TypeError('Failed to fetch');
      const body = JSON.parse(init.body);
      if (failNextSend && (body.action === 'saveWorkout' || body.action === 'addExercise')) {
        failNextSend = false;
        return reply({ ok: false, error: 'server_error' });
      }
      return reply(backend.handleRequest(body, deps));
    }) as unknown as typeof fetch,

    failNextSend() {
      failNextSend = true;
    },

    // As if the owner removed (or added back) the demo user in `members`.
    setMember(member: boolean) {
      const others = db.tabs.members.filter((row) => !isDemoYou(row));
      db.tabs = { ...db.tabs, members: member ? [...others, demoYouRow()] : others };
      storage.setItem(STORAGE_KEY, JSON.stringify(db.tabs));
    },

    isMember: () => db.tabs.members.some(isDemoYou),
  };
}

let demoBackend: ReturnType<typeof createDemoBackend> | null = null;

// Made on first use, so nothing touches storage unless demo mode is on.
export function getDemoBackend() {
  demoBackend ??= createDemoBackend(localStorage, isOnline, () => Date.now());
  return demoBackend;
}
