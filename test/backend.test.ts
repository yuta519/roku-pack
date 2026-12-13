import { createFakeCache, createFakeDb, createFakeLock, createFakeTokenInfo, fakeSha256Hex } from '../src/demo/fake-backend';

// The Apps Script code, run under Node.
const backend = require('../backend/Code.js');

const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const NOW = Date.parse('2026-12-12T20:00:00Z');
const nowSeconds = NOW / 1000;

const claims = (email: string, extra: Record<string, unknown> = {}) => ({
  aud: CLIENT_ID,
  iss: 'https://accounts.google.com',
  exp: String(nowSeconds + 3600),
  email,
  email_verified: 'true',
  sub: `sub-${email}`,
  ...extra,
});

function setup() {
  const db = createFakeDb({
    members: [
      ['email', 'display_name', 'joined_at'],
      ['member-a@example.com', 'Member A', '2026-12-01'],
      ['Member-B@Example.com ', 'Member B', '2026-12-01'],
    ],
    workouts: [['id', 'user_email', 'date', 'raw_text', 'created_at']],
    sets: [['entry_id', 'exercise', 'set', 'reps', 'weight_kg']],
  });
  const tokens = createFakeTokenInfo({
    'token-a-0123456789abcdef': claims('member-a@example.com'),
    'token-b-0123456789abcdef': claims('member-b@example.com'),
    'token-outsider-0123456789abcdef': claims('outsider@example.com'),
    'token-wrong-aud-0123456789abcdef': claims('member-a@example.com', { aud: 'someone-else.apps.googleusercontent.com' }),
    'token-wrong-iss-0123456789abcdef': claims('member-a@example.com', { iss: 'https://evil.example.com' }),
    'token-expired-0123456789abcdef': claims('member-a@example.com', { exp: String(nowSeconds - 1) }),
    'token-unverified-0123456789abcdef': claims('member-a@example.com', { email_verified: 'false' }),
  });
  const cache = createFakeCache();
  const lock = createFakeLock();
  const deps = {
    clientId: CLIENT_ID,
    nowMs: () => NOW,
    fetchTokenInfo: tokens.fetchTokenInfo,
    sha256Hex: fakeSha256Hex,
    cache,
    lock,
    db,
  };
  const call = (body: unknown, overrides: Record<string, unknown> = {}) => backend.handleRequest(body, { ...deps, ...overrides });
  return { db, tokens, cache, lock, call };
}

const entry = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  date: '2026-12-12',
  raw_text: 'Bench press: 10×60kg, 8×60kg',
  created_at: '2026-12-12T14:00:00-05:00',
  ...extra,
});
const benchSets = [
  { exercise: 'Bench press', set: 1, reps: 10, weight_kg: 60 },
  { exercise: 'Bench press', set: 2, reps: 8, weight_kg: 60 },
];

describe('who may call (fail closed)', () => {
  test('a member gets their display name', () => {
    expect(setup().call({ action: 'whoami', idToken: 'token-a-0123456789abcdef' })).toEqual({ ok: true, displayName: 'Member A' });
  });

  test('member emails match trimmed and in any case', () => {
    expect(setup().call({ action: 'whoami', idToken: 'token-b-0123456789abcdef' })).toEqual({ ok: true, displayName: 'Member B' });
  });

  test.each([
    ['no token', undefined],
    ['a token Google rejects', 'not-a-real-token'],
    ['a token for another app (wrong aud)', 'token-wrong-aud-0123456789abcdef'],
    ['a token not issued by Google', 'token-wrong-iss-0123456789abcdef'],
    ['an expired token', 'token-expired-0123456789abcdef'],
    ['an unverified email', 'token-unverified-0123456789abcdef'],
    ['a token with odd characters', 'abc def<script>'],
  ])('%s is refused as unauthenticated', (_, idToken) => {
    const t = setup();
    for (const action of ['whoami', 'save', 'history', 'feed', 'nope']) {
      expect(t.call({ action, idToken, entry: entry('e1') })).toEqual({ ok: false, error: 'unauthenticated' });
    }
    expect(t.db.tabs.workouts).toHaveLength(1);
  });

  test('a signed-in Google account that is not in members is refused, for every action', () => {
    const t = setup();
    for (const action of ['whoami', 'save', 'history', 'feed']) {
      expect(t.call({ action, idToken: 'token-outsider-0123456789abcdef', entry: entry('e1') })).toEqual({ ok: false, error: 'not_member' });
    }
    expect(t.db.tabs.workouts).toHaveLength(1);
  });

  test('with no client ID configured, everything is refused before any token check', () => {
    const t = setup();

    expect(t.call({ action: 'whoami', idToken: 'token-a-0123456789abcdef' }, { clientId: '' })).toEqual({ ok: false, error: 'not_configured' });
    expect(t.tokens.calls).toBe(0);
  });

  test('an unknown action from a member is refused', () => {
    expect(setup().call({ action: 'deleteEverything', idToken: 'token-a-0123456789abcdef' })).toEqual({ ok: false, error: 'unknown_action' });
  });

  test('a body that is not an object is a bad request', () => {
    expect(setup().call('whoami')).toEqual({ ok: false, error: 'bad_request' });
    expect(setup().call(null)).toEqual({ ok: false, error: 'bad_request' });
  });

  test('a removed member is refused at once', () => {
    const t = setup();
    expect(t.call({ action: 'whoami', idToken: 'token-a-0123456789abcdef' }).ok).toBe(true);

    t.db.tabs.members = t.db.tabs.members.filter((row) => row[0] !== 'member-a@example.com');

    expect(t.call({ action: 'whoami', idToken: 'token-a-0123456789abcdef' })).toEqual({ ok: false, error: 'not_member' });
  });

  test('a good token check is cached under a hash for a short time, never under the token', () => {
    const t = setup();
    t.call({ action: 'whoami', idToken: 'token-a-0123456789abcdef' });
    t.call({ action: 'whoami', idToken: 'token-a-0123456789abcdef' });

    expect(t.tokens.calls).toBe(1);
    expect([...t.cache.entries.keys()].some((key) => key.includes('token-a-0123456789abcdef'))).toBe(false);
    expect([...t.cache.entries.values()].some((value) => value.includes('token-a-0123456789abcdef'))).toBe(false);
  });

  test('a cached check still refuses once the token has expired', () => {
    const t = setup();
    t.call({ action: 'whoami', idToken: 'token-a-0123456789abcdef' });

    expect(t.call({ action: 'whoami', idToken: 'token-a-0123456789abcdef' }, { nowMs: () => NOW + 3601 * 1000 })).toEqual({
      ok: false,
      error: 'unauthenticated',
    });
  });

  test('an error inside never leaks details', () => {
    const t = setup();
    const broken = { ...t.db, readRows: () => { throw new Error('Sheet secret path /x'); } };

    expect(t.call({ action: 'whoami', idToken: 'token-a-0123456789abcdef' }, { db: broken })).toEqual({ ok: false, error: 'server_error' });
  });
});

describe('save', () => {
  test('stores the entry for the email in the token, never one from the body', () => {
    const t = setup();

    const result = t.call({ action: 'save', idToken: 'token-a-0123456789abcdef', email: 'member-b@example.com', entry: { ...entry('e1'), user_email: 'member-b@example.com' } });

    expect(result).toEqual({ ok: true, saved: true });
    expect(t.db.tabs.workouts[1]).toEqual(['e1', 'member-a@example.com', '2026-12-12', 'Bench press: 10×60kg, 8×60kg', '2026-12-12T14:00:00-05:00']);
  });

  test('writes the sets rows before the workouts row, under the lock', () => {
    const t = setup();
    const order: string[] = [];
    const db = { ...t.db, appendRows: (tab: string, rows: unknown[][]) => { order.push(`${tab}:${t.lock.held}`); t.db.appendRows(tab, rows as never); } };

    t.call({ action: 'save', idToken: 'token-a-0123456789abcdef', entry: entry('e1', { sets: benchSets }) }, { db });

    expect(order).toEqual(['sets:true', 'workouts:true']);
    expect(t.db.tabs.sets.slice(1)).toEqual([
      ['e1', 'Bench press', 1, 10, 60],
      ['e1', 'Bench press', 2, 8, 60],
    ]);
  });

  test('saving the same id again by the same user writes nothing (a retry)', () => {
    const t = setup();
    t.call({ action: 'save', idToken: 'token-a-0123456789abcdef', entry: entry('e1', { sets: benchSets }) });

    expect(t.call({ action: 'save', idToken: 'token-a-0123456789abcdef', entry: entry('e1', { sets: benchSets }) })).toEqual({ ok: true, saved: false });
    expect(t.db.tabs.workouts).toHaveLength(2);
    expect(t.db.tabs.sets).toHaveLength(3);
  });

  test("an id that belongs to someone else is refused, and their row is untouched", () => {
    const t = setup();
    t.call({ action: 'save', idToken: 'token-a-0123456789abcdef', entry: entry('e1') });

    expect(t.call({ action: 'save', idToken: 'token-b-0123456789abcdef', entry: entry('e1', { raw_text: 'overwrite' }) })).toEqual({ ok: false, error: 'conflict' });
    expect(t.db.tabs.workouts).toHaveLength(2);
    expect(t.db.tabs.workouts[1][1]).toBe('member-a@example.com');
  });

  test('a retry after the sets were written but not the workouts row adds no sets twice', () => {
    const t = setup();
    t.db.appendRows('sets', [["'e1", "'Bench press", 1, 10, 60], ["'e1", "'Bench press", 2, 8, 60]]);

    t.call({ action: 'save', idToken: 'token-a-0123456789abcdef', entry: entry('e1', { sets: benchSets }) });

    expect(t.db.tabs.sets).toHaveLength(3);
    expect(t.db.tabs.workouts).toHaveLength(2);
  });

  test('every text cell is written as text: nothing becomes a formula or a date', () => {
    const t = setup();
    const risky = entry('e1', {
      raw_text: '=IMPORTXML("https://example.com","//a")',
      sets: [{ exercise: '+cmd', set: 1, reps: 5, weight_kg: 20 }, { exercise: '@sum', set: 1, reps: 5, weight_kg: 0 }, { exercise: '-dip', set: 1, reps: 1, weight_kg: 1 }],
    });

    expect(t.call({ action: 'save', idToken: 'token-a-0123456789abcdef', entry: risky }).ok).toBe(true);
    expect(t.db.formulas).toEqual([]);
    expect(t.db.tabs.workouts[1][3]).toBe('=IMPORTXML("https://example.com","//a")');
    expect(t.db.tabs.sets.slice(1).map((r) => r[1])).toEqual(['+cmd', '@sum', '-dip']);
  });

  test.each([
    ['no entry', undefined],
    ['an id with odd characters', entry('../../x')],
    ['a long id', entry('x'.repeat(65))],
    ['a bad date', entry('e1', { date: '12/12/2026' })],
    ['a bad created_at', entry('e1', { created_at: 'yesterday' })],
    ['an empty note', entry('e1', { raw_text: '   ' })],
    ['a note over 5,000 characters', entry('e1', { raw_text: 'a'.repeat(5001) })],
    ['reps over 1000', entry('e1', { sets: [{ exercise: 'Row', set: 1, reps: 1001, weight_kg: 1 }] })],
    ['reps not whole', entry('e1', { sets: [{ exercise: 'Row', set: 1, reps: 8.5, weight_kg: 1 }] })],
    ['kg over 1000', entry('e1', { sets: [{ exercise: 'Row', set: 1, reps: 8, weight_kg: 1000.5 }] })],
    ['kg not a number', entry('e1', { sets: [{ exercise: 'Row', set: 1, reps: 8, weight_kg: '60' }] })],
    ['an empty exercise name', entry('e1', { sets: [{ exercise: ' ', set: 1, reps: 8, weight_kg: 1 }] })],
    ['a long exercise name', entry('e1', { sets: [{ exercise: 'x'.repeat(101), set: 1, reps: 8, weight_kg: 1 }] })],
    ['more than 50 exercises', entry('e1', { sets: Array.from({ length: 51 }, (_, i) => ({ exercise: `E${i}`, set: 1, reps: 1, weight_kg: 1 })) })],
    ['more than 500 sets', entry('e1', { sets: Array.from({ length: 501 }, (_, i) => ({ exercise: 'Row', set: (i % 1000) + 1, reps: 1, weight_kg: 1 })) })],
  ])('%s is a bad request and writes nothing', (_, bad) => {
    const t = setup();

    expect(t.call({ action: 'save', idToken: 'token-a-0123456789abcdef', entry: bad })).toEqual({ ok: false, error: 'bad_request' });
    expect(t.db.tabs.workouts).toHaveLength(1);
    expect(t.db.tabs.sets).toHaveLength(1);
  });
});

describe('history', () => {
  test("returns only the caller's own rows and their sets", () => {
    const t = setup();
    t.call({ action: 'save', idToken: 'token-a-0123456789abcdef', entry: entry('a1', { sets: benchSets }) });
    t.call({ action: 'save', idToken: 'token-b-0123456789abcdef', entry: entry('b1', { sets: [{ exercise: 'Squat', set: 1, reps: 5, weight_kg: 100 }] }) });

    expect(t.call({ action: 'history', idToken: 'token-a-0123456789abcdef' })).toEqual({
      ok: true,
      workouts: [{ id: 'a1', date: '2026-12-12', raw_text: 'Bench press: 10×60kg, 8×60kg', created_at: '2026-12-12T14:00:00-05:00' }],
      sets: [
        { entry_id: 'a1', exercise: 'Bench press', set: 1, reps: 10, weight_kg: 60 },
        { entry_id: 'a1', exercise: 'Bench press', set: 2, reps: 8, weight_kg: 60 },
      ],
    });
  });

  test('sets with no workouts row (a half-finished save) are left out', () => {
    const t = setup();
    t.db.appendRows('sets', [["'orphan", "'Row", 1, 1, 1]]);

    expect(t.call({ action: 'history', idToken: 'token-a-0123456789abcdef' }).sets).toEqual([]);
  });

  test('works with tabs not created yet', () => {
    const t = setup();
    delete t.db.tabs.workouts;
    delete t.db.tabs.sets;

    expect(t.call({ action: 'history', idToken: 'token-a-0123456789abcdef' })).toEqual({ ok: true, workouts: [], sets: [] });
  });
});

describe('feed', () => {
  function withPosts() {
    const t = setup();
    t.call({ action: 'save', idToken: 'token-a-0123456789abcdef', entry: entry('a1', { created_at: '2026-12-12T10:00:00-05:00', sets: benchSets }) });
    t.call({ action: 'save', idToken: 'token-b-0123456789abcdef', entry: entry('b1', { created_at: '2026-12-12T12:00:00-05:00', raw_text: 'ベンチ60キロ10回' }) });
    t.call({ action: 'save', idToken: 'token-a-0123456789abcdef', entry: entry('a2', { created_at: '2026-12-11T19:00:00-05:00', raw_text: 'squat 80 5x5' }) });
    return t;
  }

  test("everyone's workouts, newest first, by display name, with 'isYou' and sets, and no emails", () => {
    const result = withPosts().call({ action: 'feed', idToken: 'token-a-0123456789abcdef' });

    expect(result.ok).toBe(true);
    expect(result.items.map((i: { id: string; author: string; isYou: boolean }) => [i.id, i.author, i.isYou])).toEqual([
      ['b1', 'Member B', false],
      ['a1', 'Member A', true],
      ['a2', 'Member A', true],
    ]);
    expect(result.items[1].sets).toEqual(benchSets);
    expect(result.items[0].sets).toEqual([]);
    expect(JSON.stringify(result)).not.toMatch(/@example\.com/i);
    expect(result.nextCursor).toBeNull();
  });

  test('only current members are shown; a removed member leaves the feed but their rows stay', () => {
    const t = withPosts();
    t.db.tabs.members = t.db.tabs.members.filter((row) => !String(row[0]).toLowerCase().includes('member-b'));

    const result = t.call({ action: 'feed', idToken: 'token-a-0123456789abcdef' });

    expect(result.items.map((i: { id: string }) => i.id)).toEqual(['a1', 'a2']);
    expect(t.db.tabs.workouts).toHaveLength(4);
  });

  test('pages with a cursor: no item twice, none missed', () => {
    const t = withPosts();

    const first = t.call({ action: 'feed', idToken: 'token-a-0123456789abcdef', limit: 2 });
    const second = t.call({ action: 'feed', idToken: 'token-a-0123456789abcdef', limit: 2, cursor: first.nextCursor });

    expect(first.items.map((i: { id: string }) => i.id)).toEqual(['b1', 'a1']);
    expect(second.items.map((i: { id: string }) => i.id)).toEqual(['a2']);
    expect(second.nextCursor).toBeNull();
  });

  test('at most 50 per page, and a bad cursor is a bad request', () => {
    const t = setup();
    for (let i = 0; i < 55; i++) {
      t.call({ action: 'save', idToken: 'token-a-0123456789abcdef', entry: entry(`e${i}`, { created_at: `2026-12-12T${String(10 + (i % 10)).padStart(2, '0')}:${String(i).padStart(2, '0')}:00-05:00` }) });
    }

    const page = t.call({ action: 'feed', idToken: 'token-a-0123456789abcdef', limit: 500 });
    expect(page.items).toHaveLength(50);
    expect(page.nextCursor).not.toBeNull();
    expect(t.call({ action: 'feed', idToken: 'token-a-0123456789abcdef', cursor: 'x|y|z' })).toEqual({ ok: false, error: 'bad_request' });
  });
});

describe('the Apps Script entry points', () => {
  test('setup creates the missing tabs with their headers', () => {
    const db = createFakeDb({});
    backend.ensureTabs(db);

    expect(db.tabs).toEqual({
      members: [['email', 'display_name', 'joined_at']],
      workouts: [['id', 'user_email', 'date', 'raw_text', 'created_at']],
      sets: [['entry_id', 'exercise', 'set', 'reps', 'weight_kg']],
    });
  });

  test('parsing the POST body: text/plain JSON, size limited', () => {
    expect(backend.parseBody({ postData: { contents: '{"action":"whoami"}' } })).toEqual({ action: 'whoami' });
    expect(backend.parseBody({ postData: { contents: 'not json' } })).toBeNull();
    expect(backend.parseBody({})).toBeNull();
    expect(backend.parseBody({ postData: { contents: JSON.stringify({ x: 'a'.repeat(300000) }) } })).toBeNull();
  });
});
