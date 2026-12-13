import { createFakeCache, createFakeDb, createFakeLock, createFakeTokenInfo, fakeSha256Hex } from '../src/demo/fake-backend';

// The Apps Script code, run under Node.
const backend = require('../backend/Code.js');

const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const NOW = Date.parse('2026-12-12T20:00:00Z');
const nowSeconds = NOW / 1000;

// Canonical (lower-case, version 4) UUIDs, as the app makes.
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ID = { e1: uuid(1), a1: uuid(2), a2: uuid(3), b1: uuid(4), orphan: uuid(5) };

// An ID token shaped like Google's, so the backend can read its payload before asking Google.
const jwt = (payload: Record<string, unknown>, signature = 'signature') =>
  [{ alg: 'RS256' }, payload].map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.') + '.' + signature;

const claims = (email: string, extra: Record<string, unknown> = {}) => ({
  aud: CLIENT_ID,
  iss: 'https://accounts.google.com',
  exp: String(nowSeconds + 3600),
  email,
  email_verified: 'true',
  sub: `sub-${email}`,
  ...extra,
});

const tokenClaims = {
  a: claims('member-a@example.com'),
  b: claims('member-b@example.com'),
  outsider: claims('outsider@example.com'),
  wrong_aud: claims('member-a@example.com', { aud: 'someone-else.apps.googleusercontent.com' }),
  wrong_iss: claims('member-a@example.com', { iss: 'https://evil.example.com' }),
  expired: claims('member-a@example.com', { exp: String(nowSeconds - 1) }),
  unverified: claims('member-a@example.com', { email_verified: 'false' }),
  // Member A's address, but a different Google account (e.g. a recycled email).
  other_account_a: claims('member-a@example.com', { sub: 'someone-else' }),
};
const TOKENS = Object.fromEntries(Object.entries(tokenClaims).map(([name, c]) => [name, jwt(c)])) as Record<keyof typeof tokenClaims, string>;

function setup() {
  const db = createFakeDb({
    members: [
      ['email', 'display_name', 'joined_at', 'google_sub'],
      ['member-a@example.com', 'Member A', '2026-12-01', ''],
      ['Member-B@Example.com ', 'Member B', '2026-12-01', ''],
    ],
    workouts: [['id', 'user_email', 'date', 'raw_text', 'created_at', 'user_sub']],
    sets: [['entry_id', 'exercise', 'set', 'reps', 'weight_kg']],
  });
  const tokens = createFakeTokenInfo(Object.fromEntries(Object.entries(tokenClaims).map(([name, c]) => [TOKENS[name as keyof typeof TOKENS], c])));
  const cache = createFakeCache();
  const lock = createFakeLock();
  const deps = {
    clientId: CLIENT_ID,
    nowMs: () => NOW,
    fetchTokenInfo: tokens.fetchTokenInfo,
    sha256Hex: fakeSha256Hex,
    decodeBase64Url: (text: string) => Buffer.from(text, 'base64url').toString('utf8'),
    flush: () => db.flush(),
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
    expect(setup().call({ action: 'whoami', idToken: TOKENS.a })).toEqual({ ok: true, displayName: 'Member A' });
  });

  test('member emails match trimmed and in any case', () => {
    expect(setup().call({ action: 'whoami', idToken: TOKENS.b })).toEqual({ ok: true, displayName: 'Member B' });
  });

  test.each([
    ['no token', undefined],
    ['a token Google rejects', 'not-a-real-token'],
    ['a token for another app (wrong aud)', TOKENS.wrong_aud],
    ['a token not issued by Google', TOKENS.wrong_iss],
    ['an expired token', TOKENS.expired],
    ['an unverified email', TOKENS.unverified],
    ['a token with odd characters', 'abc def<script>'],
  ])('%s is refused as unauthenticated', (_, idToken) => {
    const t = setup();
    for (const action of ['whoami', 'save', 'history', 'feed', 'nope']) {
      expect(t.call({ action, idToken, entry: entry(ID.e1) })).toEqual({ ok: false, error: 'unauthenticated' });
    }
    expect(t.db.tabs.workouts).toHaveLength(1);
  });

  test('a signed-in Google account that is not in members is refused, for every action', () => {
    const t = setup();
    for (const action of ['whoami', 'save', 'history', 'feed']) {
      expect(t.call({ action, idToken: TOKENS.outsider, entry: entry(ID.e1) })).toEqual({ ok: false, error: 'not_member' });
    }
    expect(t.db.tabs.workouts).toHaveLength(1);
  });

  test('with no client ID configured, everything is refused before any token check', () => {
    const t = setup();

    expect(t.call({ action: 'whoami', idToken: TOKENS.a }, { clientId: '' })).toEqual({ ok: false, error: 'not_configured' });
    expect(t.tokens.calls).toBe(0);
  });

  test('an unknown action from a member is refused', () => {
    expect(setup().call({ action: 'deleteEverything', idToken: TOKENS.a })).toEqual({ ok: false, error: 'unknown_action' });
  });

  test('a body that is not an object is a bad request', () => {
    expect(setup().call('whoami')).toEqual({ ok: false, error: 'bad_request' });
    expect(setup().call(null)).toEqual({ ok: false, error: 'bad_request' });
  });

  test('a removed member is refused at once', () => {
    const t = setup();
    expect(t.call({ action: 'whoami', idToken: TOKENS.a }).ok).toBe(true);

    t.db.tabs.members = t.db.tabs.members.filter((row) => row[0] !== 'member-a@example.com');

    expect(t.call({ action: 'whoami', idToken: TOKENS.a })).toEqual({ ok: false, error: 'not_member' });
  });

  test('a good token check is cached under a hash for a short time, never under the token', () => {
    const t = setup();
    t.call({ action: 'whoami', idToken: TOKENS.a });
    t.call({ action: 'whoami', idToken: TOKENS.a });

    expect(t.tokens.calls).toBe(1);
    expect([...t.cache.entries.keys()].some((key) => key.includes(TOKENS.a))).toBe(false);
    expect([...t.cache.entries.values()].some((value) => value.includes(TOKENS.a))).toBe(false);
  });

  test('a cached check still refuses once the token has expired', () => {
    const t = setup();
    t.call({ action: 'whoami', idToken: TOKENS.a });

    expect(t.call({ action: 'whoami', idToken: TOKENS.a }, { nowMs: () => NOW + 3601 * 1000 })).toEqual({
      ok: false,
      error: 'unauthenticated',
    });
  });

  test('an error inside never leaks details', () => {
    const t = setup();
    const broken = { ...t.db, readRows: () => { throw new Error('Sheet secret path /x'); } };

    expect(t.call({ action: 'whoami', idToken: TOKENS.a }, { db: broken })).toEqual({ ok: false, error: 'server_error' });
  });
});

describe('save', () => {
  test('stores the entry for the email in the token, never one from the body', () => {
    const t = setup();

    const result = t.call({ action: 'save', idToken: TOKENS.a, email: 'member-b@example.com', entry: { ...entry(ID.e1), user_email: 'member-b@example.com' } });

    expect(result).toEqual({ ok: true, saved: true });
    expect(t.db.tabs.workouts[1]).toEqual([
      ID.e1,
      'member-a@example.com',
      '2026-12-12',
      'Bench press: 10×60kg, 8×60kg',
      '2026-12-12T14:00:00-05:00',
      'sub-member-a@example.com',
    ]);
  });

  test('writes the sets rows before the workouts row, under the lock', () => {
    const t = setup();
    const order: string[] = [];
    const db = { ...t.db, appendRows: (tab: string, rows: unknown[][]) => { order.push(`${tab}:${t.lock.held}`); t.db.appendRows(tab, rows as never); } };

    t.call({ action: 'save', idToken: TOKENS.a, entry: entry(ID.e1, { sets: benchSets }) }, { db });

    expect(order).toEqual(['sets:true', 'workouts:true']);
    expect(t.db.tabs.sets.slice(1)).toEqual([
      [ID.e1, 'Bench press', 1, 10, 60],
      [ID.e1, 'Bench press', 2, 8, 60],
    ]);
  });

  test('saving the same id again by the same user writes nothing (a retry)', () => {
    const t = setup();
    t.call({ action: 'save', idToken: TOKENS.a, entry: entry(ID.e1, { sets: benchSets }) });

    expect(t.call({ action: 'save', idToken: TOKENS.a, entry: entry(ID.e1, { sets: benchSets }) })).toEqual({ ok: true, saved: false });
    expect(t.db.tabs.workouts).toHaveLength(2);
    expect(t.db.tabs.sets).toHaveLength(3);
  });

  test("an id that belongs to someone else is refused, and their row is untouched", () => {
    const t = setup();
    t.call({ action: 'save', idToken: TOKENS.a, entry: entry(ID.e1) });

    expect(t.call({ action: 'save', idToken: TOKENS.b, entry: entry(ID.e1, { raw_text: 'overwrite' }) })).toEqual({ ok: false, error: 'conflict' });
    expect(t.db.tabs.workouts).toHaveLength(2);
    expect(t.db.tabs.workouts[1][1]).toBe('member-a@example.com');
  });

  test('a retry after the sets were written but not the workouts row adds no sets twice', () => {
    const t = setup();
    t.db.appendRows('sets', [[`'${ID.e1}`, "'Bench press", 1, 10, 60], [`'${ID.e1}`, "'Bench press", 2, 8, 60]]);

    t.call({ action: 'save', idToken: TOKENS.a, entry: entry(ID.e1, { sets: benchSets }) });

    expect(t.db.tabs.sets).toHaveLength(3);
    expect(t.db.tabs.workouts).toHaveLength(2);
  });

  test('every text cell is written as text: nothing becomes a formula or a date', () => {
    const t = setup();
    const risky = entry(ID.e1, {
      raw_text: '=IMPORTXML("https://example.com","//a")',
      sets: [{ exercise: '+cmd', set: 1, reps: 5, weight_kg: 20 }, { exercise: '@sum', set: 1, reps: 5, weight_kg: 0 }, { exercise: '-dip', set: 1, reps: 1, weight_kg: 1 }],
    });

    expect(t.call({ action: 'save', idToken: TOKENS.a, entry: risky }).ok).toBe(true);
    expect(t.db.formulas).toEqual([]);
    expect(t.db.tabs.workouts[1][3]).toBe('=IMPORTXML("https://example.com","//a")');
    expect(t.db.tabs.sets.slice(1).map((r) => r[1])).toEqual(['+cmd', '@sum', '-dip']);
  });

  test.each([
    ['no entry', undefined],
    ['an id with odd characters', entry('../../x')],
    ['a long id', entry('x'.repeat(65))],
    ['an id that is not a UUID', entry('e1')],
    ['an id like constructor', entry('constructor')],
    ['an id like __proto__', entry('__proto__')],
    ['an upper-case UUID', entry('ABCDEF12-0000-4000-8000-000000000001')],
    ['a bad date', entry(ID.e1, { date: '12/12/2026' })],
    ['a bad created_at', entry(ID.e1, { created_at: 'yesterday' })],
    ['an empty note', entry(ID.e1, { raw_text: '   ' })],
    ['a note over 5,000 characters', entry(ID.e1, { raw_text: 'a'.repeat(5001) })],
    ['reps over 1000', entry(ID.e1, { sets: [{ exercise: 'Row', set: 1, reps: 1001, weight_kg: 1 }] })],
    ['reps not whole', entry(ID.e1, { sets: [{ exercise: 'Row', set: 1, reps: 8.5, weight_kg: 1 }] })],
    ['kg over 1000', entry(ID.e1, { sets: [{ exercise: 'Row', set: 1, reps: 8, weight_kg: 1000.5 }] })],
    ['kg not a number', entry(ID.e1, { sets: [{ exercise: 'Row', set: 1, reps: 8, weight_kg: '60' }] })],
    ['an empty exercise name', entry(ID.e1, { sets: [{ exercise: ' ', set: 1, reps: 8, weight_kg: 1 }] })],
    ['a long exercise name', entry(ID.e1, { sets: [{ exercise: 'x'.repeat(101), set: 1, reps: 8, weight_kg: 1 }] })],
    ['more than 50 exercises', entry(ID.e1, { sets: Array.from({ length: 51 }, (_, i) => ({ exercise: `E${i}`, set: 1, reps: 1, weight_kg: 1 })) })],
    ['more than 500 sets', entry(ID.e1, { sets: Array.from({ length: 501 }, (_, i) => ({ exercise: 'Row', set: (i % 1000) + 1, reps: 1, weight_kg: 1 })) })],
  ])('%s is a bad request and writes nothing', (_, bad) => {
    const t = setup();

    expect(t.call({ action: 'save', idToken: TOKENS.a, entry: bad })).toEqual({ ok: false, error: 'bad_request' });
    expect(t.db.tabs.workouts).toHaveLength(1);
    expect(t.db.tabs.sets).toHaveLength(1);
  });
});

describe('history', () => {
  test("returns only the caller's own rows and their sets", () => {
    const t = setup();
    t.call({ action: 'save', idToken: TOKENS.a, entry: entry(ID.a1, { sets: benchSets }) });
    t.call({ action: 'save', idToken: TOKENS.b, entry: entry(ID.b1, { sets: [{ exercise: 'Squat', set: 1, reps: 5, weight_kg: 100 }] }) });

    expect(t.call({ action: 'history', idToken: TOKENS.a })).toEqual({
      ok: true,
      workouts: [{ id: ID.a1, date: '2026-12-12', raw_text: 'Bench press: 10×60kg, 8×60kg', created_at: '2026-12-12T14:00:00-05:00' }],
      sets: [
        { entry_id: ID.a1, exercise: 'Bench press', set: 1, reps: 10, weight_kg: 60 },
        { entry_id: ID.a1, exercise: 'Bench press', set: 2, reps: 8, weight_kg: 60 },
      ],
    });
  });

  test('sets with no workouts row (a half-finished save) are left out', () => {
    const t = setup();
    t.db.appendRows('sets', [[`'${ID.orphan}`, "'Row", 1, 1, 1]]);

    expect(t.call({ action: 'history', idToken: TOKENS.a }).sets).toEqual([]);
  });

  test('works with tabs not created yet', () => {
    const t = setup();
    delete t.db.tabs.workouts;
    delete t.db.tabs.sets;

    expect(t.call({ action: 'history', idToken: TOKENS.a })).toEqual({ ok: true, workouts: [], sets: [] });
  });
});

describe('feed', () => {
  function withPosts() {
    const t = setup();
    t.call({ action: 'save', idToken: TOKENS.a, entry: entry(ID.a1, { created_at: '2026-12-12T10:00:00-05:00', sets: benchSets }) });
    t.call({ action: 'save', idToken: TOKENS.b, entry: entry(ID.b1, { created_at: '2026-12-12T12:00:00-05:00', raw_text: 'ベンチ60キロ10回' }) });
    t.call({ action: 'save', idToken: TOKENS.a, entry: entry(ID.a2, { created_at: '2026-12-11T19:00:00-05:00', raw_text: 'squat 80 5x5' }) });
    return t;
  }

  test("everyone's workouts, newest first, by display name, with 'isYou' and sets, and no emails", () => {
    const result = withPosts().call({ action: 'feed', idToken: TOKENS.a });

    expect(result.ok).toBe(true);
    expect(result.items.map((i: { id: string; author: string; isYou: boolean }) => [i.id, i.author, i.isYou])).toEqual([
      [ID.b1, 'Member B', false],
      [ID.a1, 'Member A', true],
      [ID.a2, 'Member A', true],
    ]);
    expect(result.items[1].sets).toEqual(benchSets);
    expect(result.items[0].sets).toEqual([]);
    expect(JSON.stringify(result)).not.toMatch(/@example\.com/i);
    expect(result.nextCursor).toBeNull();
  });

  test('only current members are shown; a removed member leaves the feed but their rows stay', () => {
    const t = withPosts();
    t.db.tabs.members = t.db.tabs.members.filter((row) => !String(row[0]).toLowerCase().includes('member-b'));

    const result = t.call({ action: 'feed', idToken: TOKENS.a });

    expect(result.items.map((i: { id: string }) => i.id)).toEqual([ID.a1, ID.a2]);
    expect(t.db.tabs.workouts).toHaveLength(4);
  });

  test('pages with a cursor: no item twice, none missed', () => {
    const t = withPosts();

    const first = t.call({ action: 'feed', idToken: TOKENS.a, limit: 2 });
    const second = t.call({ action: 'feed', idToken: TOKENS.a, limit: 2, cursor: first.nextCursor });

    expect(first.items.map((i: { id: string }) => i.id)).toEqual([ID.b1, ID.a1]);
    expect(second.items.map((i: { id: string }) => i.id)).toEqual([ID.a2]);
    expect(second.nextCursor).toBeNull();
  });

  test('at most 50 per page, and a bad cursor is a bad request', () => {
    const t = setup();
    for (let i = 0; i < 55; i++) {
      t.call({ action: 'save', idToken: TOKENS.a, entry: entry(uuid(100 + i), { created_at: `2026-12-12T${String(10 + (i % 10)).padStart(2, '0')}:${String(i).padStart(2, '0')}:00-05:00` }) });
    }

    const page = t.call({ action: 'feed', idToken: TOKENS.a, limit: 500 });
    expect(page.items).toHaveLength(50);
    expect(page.nextCursor).not.toBeNull();
    expect(t.call({ action: 'feed', idToken: TOKENS.a, cursor: 'x|y|z' })).toEqual({ ok: false, error: 'bad_request' });
  });
});

describe('the Apps Script entry points', () => {
  test('setup creates the missing tabs with their headers', () => {
    const db = createFakeDb({});
    backend.ensureTabs(db);

    expect(db.tabs).toEqual({
      members: [['email', 'display_name', 'joined_at', 'google_sub']],
      workouts: [['id', 'user_email', 'date', 'raw_text', 'created_at', 'user_sub']],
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

describe('fix round: v2.0 backend', () => {
  test('with no spreadsheet configured (setup not run), everything is refused', () => {
    expect(setup().call({ action: 'whoami', idToken: TOKENS.a }, { db: null })).toEqual({ ok: false, error: 'not_configured' });
  });

  describe('orphan sets (a save interrupted after the sets write)', () => {
    function interrupted() {
      const t = setup();
      // The earlier save wrote its sets, then failed before the workouts row.
      t.db.appendRows('sets', [[`'${ID.e1}`, "'Old exercise", 1, 1, 1]]);
      return t;
    }

    test('a retry by the same user with different sets keeps only the new sets', () => {
      const t = interrupted();

      expect(t.call({ action: 'save', idToken: TOKENS.a, entry: entry(ID.e1, { sets: benchSets }) })).toEqual({ ok: true, saved: true });
      expect(t.db.tabs.sets.slice(1)).toEqual([
        [ID.e1, 'Bench press', 1, 10, 60],
        [ID.e1, 'Bench press', 2, 8, 60],
      ]);
    });

    test('another user saving that id gets only their own sets', () => {
      const t = interrupted();

      t.call({ action: 'save', idToken: TOKENS.b, entry: entry(ID.e1, { sets: [{ exercise: 'Squat', set: 1, reps: 5, weight_kg: 100 }] }) });

      expect(t.db.tabs.sets.slice(1)).toEqual([[ID.e1, 'Squat', 1, 5, 100]]);
      expect(t.db.tabs.workouts[1][1]).toBe('member-b@example.com');
    });

    test('a voice note with that id leaves no orphan sets behind', () => {
      const t = interrupted();

      t.call({ action: 'save', idToken: TOKENS.a, entry: entry(ID.e1, { raw_text: 'squat 80' }) });

      expect(t.db.tabs.sets).toHaveLength(1);
    });
  });

  test('writes are flushed after the sets and after the workouts row, before the lock is released', () => {
    const t = setup();
    const events: string[] = [];
    const db = {
      ...t.db,
      appendRows: (tab: string, rows: never) => {
        events.push(`append ${tab}`);
        t.db.appendRows(tab, rows);
      },
    };
    const flush = () => events.push(`flush (lock held: ${t.lock.held})`);
    // The first request records the member's Google account id (its own flush); count after it.
    t.call({ action: 'whoami', idToken: TOKENS.a });

    t.call({ action: 'save', idToken: TOKENS.a, entry: entry(ID.e1, { sets: benchSets }) }, { db, flush });

    expect(events).toEqual(['append sets', 'flush (lock held: true)', 'append workouts', 'flush (lock held: true)']);
  });

  test.each(['constructor', '__proto__', 'hasOwnProperty', 'toString'])('an action named %s is unknown', (action) => {
    expect(setup().call({ action, idToken: TOKENS.a })).toEqual({ ok: false, error: 'unknown_action' });
  });

  describe('identity: the Google account is fixed on first sign-in', () => {
    test("a member's first sign-in records their Google account id", () => {
      const t = setup();

      t.call({ action: 'whoami', idToken: TOKENS.a });

      expect(t.db.tabs.members[1][3]).toBe('sub-member-a@example.com');
    });

    test('afterwards, another Google account with the same email is refused', () => {
      const t = setup();
      t.call({ action: 'whoami', idToken: TOKENS.a });

      expect(t.call({ action: 'whoami', idToken: TOKENS.other_account_a })).toEqual({ ok: false, error: 'not_member' });
      expect(t.call({ action: 'whoami', idToken: TOKENS.a }).ok).toBe(true);
      expect(t.db.tabs.members[1][3]).toBe('sub-member-a@example.com');
    });

    test('a token with no account id is refused', () => {
      const t = setup();
      const noSub = jwt({ ...claims('member-a@example.com'), sub: undefined });
      t.tokens.claimsByToken[noSub] = { ...claims('member-a@example.com'), sub: undefined };

      expect(t.call({ action: 'whoami', idToken: noSub })).toEqual({ ok: false, error: 'unauthenticated' });
    });
  });

  describe('created_at range', () => {
    test.each([
      ['2019-12-31T23:59:59Z', false],
      ['2020-01-01T00:00:00Z', true],
      [new Date(NOW + 86_400_000).toISOString(), true],
      [new Date(NOW + 86_400_000 + 1000).toISOString(), false],
    ])('%s is accepted: %s', (created_at, accepted) => {
      const result = setup().call({ action: 'save', idToken: TOKENS.a, entry: entry(ID.e1, { created_at }) });

      expect(result.ok).toBe(accepted);
    });

    test('the cursor reads back exactly what it wrote', () => {
      const t = setup();
      t.call({ action: 'save', idToken: TOKENS.a, entry: entry(ID.a1, { created_at: '2020-01-01T00:00:00Z' }) });
      t.call({ action: 'save', idToken: TOKENS.a, entry: entry(ID.a2, { created_at: '2020-01-01T00:00:00Z' }) });

      const first = t.call({ action: 'feed', idToken: TOKENS.a, limit: 1 });
      const second = t.call({ action: 'feed', idToken: TOKENS.a, limit: 1, cursor: first.nextCursor });

      expect(first.nextCursor).toBe(`${Date.parse('2020-01-01T00:00:00Z')}|${first.items[0].id}`);
      expect([first.items[0].id, second.items[0].id].sort()).toEqual([ID.a1, ID.a2].sort());
    });
  });

  describe('quota guard: the token is read before asking Google', () => {
    test.each([
      ['a token for another app', TOKENS.wrong_aud],
      ['an expired token', TOKENS.expired],
      ['something that is not a JWT', 'abcdefghijklmnopqrstuvwxyz0123456789'],
    ])('%s is refused without calling tokeninfo', (_, idToken) => {
      const t = setup();

      expect(t.call({ action: 'whoami', idToken })).toEqual({ ok: false, error: 'unauthenticated' });
      expect(t.tokens.calls).toBe(0);
    });

    test('a token with the right audience but a forged signature still fails at tokeninfo', () => {
      const t = setup();
      const forged = jwt(claims('member-a@example.com'), 'forged');

      expect(t.call({ action: 'whoami', idToken: forged })).toEqual({ ok: false, error: 'unauthenticated' });
      expect(t.tokens.calls).toBe(1);
    });
  });
});

describe('fix round 2: rows belong to a Google account, not an email', () => {
  // The owner clears Member A's google_sub, and the address now belongs to someone else (a recycled email).
  function recycled() {
    const t = setup();
    t.call({ action: 'save', idToken: TOKENS.a, entry: entry(ID.a1, { sets: benchSets }) });
    t.db.tabs.members = t.db.tabs.members.map((row) => (row[0] === 'member-a@example.com' ? [row[0], row[1], row[2], ''] : row));
    expect(t.call({ action: 'whoami', idToken: TOKENS.other_account_a }).ok).toBe(true);
    return t;
  }

  test("the new holder of a recycled email sees none of the old holder's rows in History", () => {
    expect(recycled().call({ action: 'history', idToken: TOKENS.other_account_a })).toEqual({ ok: true, workouts: [], sets: [] });
  });

  test("the old holder's rows leave the feed; they are not shown as the new holder's", () => {
    const result = recycled().call({ action: 'feed', idToken: TOKENS.b });

    expect(result.items.map((i: { id: string }) => i.id)).toEqual([]);
  });

  test("the new holder cannot claim the old holder's entry id", () => {
    const t = recycled();

    expect(t.call({ action: 'save', idToken: TOKENS.other_account_a, entry: entry(ID.a1) })).toEqual({ ok: false, error: 'conflict' });
  });

  test("a member's own retry is still matched by their Google account", () => {
    const t = setup();
    t.call({ action: 'save', idToken: TOKENS.a, entry: entry(ID.a1) });

    expect(t.call({ action: 'save', idToken: TOKENS.a, entry: entry(ID.a1) })).toEqual({ ok: true, saved: false });
  });

  test('old rows with no user_sub are left out of History and the feed', () => {
    const t = setup();
    t.call({ action: 'whoami', idToken: TOKENS.a });
    t.db.appendRows('workouts', [[`'${ID.a2}`, "'member-a@example.com", "'2026-12-12", "'old row", "'2026-12-12T10:00:00-05:00", '']]);

    expect(t.call({ action: 'history', idToken: TOKENS.a }).workouts).toEqual([]);
    expect(t.call({ action: 'feed', idToken: TOKENS.a }).items).toEqual([]);
  });

  test('members are read once per request', () => {
    const t = setup();
    t.call({ action: 'whoami', idToken: TOKENS.a });
    let reads = 0;
    const db = { ...t.db, readRows: (tab: string) => { if (tab === 'members') reads += 1; return t.db.readRows(tab); } };

    t.call({ action: 'feed', idToken: TOKENS.a }, { db });

    expect(reads).toBe(1);
  });
});
