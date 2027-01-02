import { createHmac } from 'node:crypto';

import { CATEGORIES } from '../../packages/domain/src/categories';
import { createFakeCache, createFakeDb, createFakeLock, createFakeTokenInfo, fakeSha256Hex } from './helpers/fake-backend';
import { loadBackend } from './helpers/load-backend';

// The Apps Script code, run under Node.
const backend = loadBackend();

const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const NOW = Date.parse('2026-12-15T20:00:00Z');
const nowSeconds = NOW / 1000;

// Canonical (lower-case, version 4) UUIDs, as the app makes.
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ID = { w1: uuid(1), a1: uuid(2), a2: uuid(3), b1: uuid(4), orphan: uuid(5), bench: uuid(10), squat: uuid(11), newEx: uuid(12) };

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
  // Member A's address, but a different Google account (e.g. a recycled email, or A's new account).
  other_account_a: claims('member-a@example.com', { sub: 'someone-else' }),
  // Member A's Google account after its address changed.
  a_new_email: claims('renamed-a@example.com', { sub: 'sub-member-a@example.com' }),
};
const TOKENS = Object.fromEntries(Object.entries(tokenClaims).map(([name, c]) => [name, jwt(c)])) as Record<keyof typeof tokenClaims, string>;

const MEMBER = { user_id: 0, email: 1, name: 2, sub: 3 };

function setup() {
  const db = createFakeDb({
    members: [
      ['user_id', 'email', 'display_name', 'google_sub', 'joined_at'],
      ['', 'member-a@example.com', 'Member A', '', '2026-12-01'],
      ['', 'Member-B@Example.com ', 'Member B', '', '2026-12-01'],
    ],
    exercises: [
      ['id', 'category', 'name', 'created_by', 'created_at'],
      [ID.bench, 'chest', 'Bench press', 'seed', '2026-12-01T00:00:00.000Z', 'ベンチプレス'],
      [ID.squat, 'legs', 'Squat', 'seed', '2026-12-01T00:00:00.000Z', 'スクワット'],
    ],
    workouts: [['id', 'user_id', 'started_at', 'finished_at', 'date']],
    sets: [['id', 'workout_id', 'exercise_id', 'position', 'reps', 'weight_kg']],
    voice_notes: [['id', 'workout_id', 'text', 'created_at']],
  });
  const tokens = createFakeTokenInfo(Object.fromEntries(Object.entries(tokenClaims).map(([name, c]) => [TOKENS[name as keyof typeof TOKENS], c])));
  const cache = createFakeCache();
  const lock = createFakeLock();
  let ids = 0;
  const deps = {
    clientId: CLIENT_ID,
    nowMs: () => NOW,
    newId: () => uuid(9000 + ++ids),
    fetchTokenInfo: tokens.fetchTokenInfo,
    sha256Hex: fakeSha256Hex,
    decodeBase64Url: (text: string) => Buffer.from(text, 'base64url').toString('utf8'),
    flush: () => db.flush(),
    cache,
    lock,
    db,
  };
  const call = (body: unknown, overrides: Record<string, unknown> = {}) => backend.handleRequest(body, { ...deps, ...overrides });
  const userIdOf = (email: string) => db.tabs.members.find((row) => String(row[MEMBER.email]).trim().toLowerCase() === email)?.[MEMBER.user_id];
  return { db, deps, tokens, cache, lock, call, userIdOf };
}

const workout = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  date: '2026-12-15',
  started_at: '2026-12-15T13:00:00-05:00',
  finished_at: '2026-12-15T14:10:00-05:00',
  sets: [
    { exercise_id: ID.bench, position: 1, reps: 10, weight_kg: 60 },
    { exercise_id: ID.squat, position: 2, reps: 5, weight_kg: 100 },
    { exercise_id: ID.bench, position: 3, reps: 8, weight_kg: 60 },
  ],
  voice_notes: [{ text: 'felt strong', created_at: '2026-12-15T13:30:00-05:00' }],
  kudos: [],
  comments: [],
  ...extra,
});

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
    for (const action of ['whoami', 'exercises', 'addExercise', 'saveWorkout', 'convertVoiceNotes', 'deleteWorkout', 'updateWorkoutSets', 'history', 'feed', 'nope']) {
      expect(t.call({ action, idToken, workout: workout(ID.w1), workoutId: ID.w1, sets: [], exercise: { id: ID.newEx, category: 'back', name: 'Row' } })).toEqual({
        ok: false,
        error: 'unauthenticated',
      });
    }
    expect(t.db.tabs.workouts).toHaveLength(1);
    expect(t.db.tabs.exercises).toHaveLength(3);
  });

  test('a signed-in Google account that is not in members is refused, for every action', () => {
    const t = setup();
    for (const action of ['whoami', 'exercises', 'addExercise', 'saveWorkout', 'convertVoiceNotes', 'history', 'feed']) {
      expect(t.call({ action, idToken: TOKENS.outsider, workout: workout(ID.w1), exercise: { id: ID.newEx, category: 'back', name: 'Row' } })).toEqual({
        ok: false,
        error: 'not_member',
      });
    }
    expect(t.db.tabs.workouts).toHaveLength(1);
    expect(t.db.tabs.exercises).toHaveLength(3);
  });

  test('with no client ID or no spreadsheet configured, everything is refused before any token check', () => {
    const t = setup();

    expect(t.call({ action: 'whoami', idToken: TOKENS.a }, { clientId: '' })).toEqual({ ok: false, error: 'not_configured' });
    expect(t.call({ action: 'whoami', idToken: TOKENS.a }, { db: null })).toEqual({ ok: false, error: 'not_configured' });
    expect(t.tokens.calls).toBe(0);
  });

  test.each(['deleteEverything', 'save', 'constructor', '__proto__', 'hasOwnProperty', 'toString'])('the action %s is unknown', (action) => {
    expect(setup().call({ action, idToken: TOKENS.a })).toEqual({ ok: false, error: 'unknown_action' });
  });

  test('a body that is not an object is a bad request', () => {
    expect(setup().call('whoami')).toEqual({ ok: false, error: 'bad_request' });
    expect(setup().call(null)).toEqual({ ok: false, error: 'bad_request' });
  });

  test('a removed member is refused at once', () => {
    const t = setup();
    expect(t.call({ action: 'whoami', idToken: TOKENS.a }).ok).toBe(true);

    t.db.tabs.members = t.db.tabs.members.filter((row) => row[MEMBER.email] !== 'member-a@example.com');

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

    expect(t.call({ action: 'whoami', idToken: TOKENS.a }, { nowMs: () => NOW + 3601 * 1000 })).toEqual({ ok: false, error: 'unauthenticated' });
  });

  test('an error inside never leaks details', () => {
    const t = setup();
    const broken = { ...t.db, readRows: () => { throw new Error('Sheet secret path /x'); } };

    expect(t.call({ action: 'whoami', idToken: TOKENS.a }, { db: broken })).toEqual({ ok: false, error: 'server_error' });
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

      expect(t.call({ action: 'whoami', idToken: jwt(claims('member-a@example.com'), 'forged') })).toEqual({ ok: false, error: 'unauthenticated' });
      expect(t.tokens.calls).toBe(1);
    });
  });

  test('a token with no account id is refused', () => {
    const t = setup();
    const noSub = jwt({ ...claims('member-a@example.com'), sub: undefined });
    t.tokens.claimsByToken[noSub] = { ...claims('member-a@example.com'), sub: undefined };

    expect(t.call({ action: 'whoami', idToken: noSub })).toEqual({ ok: false, error: 'unauthenticated' });
  });
});

describe('identity: sub → google_sub → user_id', () => {
  test("the first sign-in records the Google account id and makes the member's user_id", () => {
    const t = setup();

    t.call({ action: 'whoami', idToken: TOKENS.a });

    const row = t.db.tabs.members[1];
    expect(row[MEMBER.sub]).toBe('sub-member-a@example.com');
    expect(row[MEMBER.user_id]).toMatch(/^[0-9a-f-]{36}$/);
  });

  test('an existing user_id is kept', () => {
    const t = setup();
    t.db.tabs.members[1][MEMBER.user_id] = uuid(700);

    t.call({ action: 'whoami', idToken: TOKENS.a });

    expect(t.db.tabs.members[1][MEMBER.user_id]).toBe(uuid(700));
  });

  test.each([
    ['shared with another row', (t: ReturnType<typeof setup>) => (t.db.tabs.members[2][MEMBER.user_id] = uuid(700))],
    ['not a canonical id', (t: ReturnType<typeof setup>) => (t.db.tabs.members[1][MEMBER.user_id] = 'Kept-ID')],
  ])('a user_id %s never lets anyone in, and nothing is written', (_, spoil) => {
    const t = setup();
    t.db.tabs.members[1][MEMBER.user_id] = uuid(700);
    spoil(t);

    expect(t.call({ action: 'whoami', idToken: TOKENS.a })).toEqual({ ok: false, error: 'not_member' });
    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.w1) })).toEqual({ ok: false, error: 'not_member' });
    expect(t.db.tabs.workouts).toHaveLength(1);
  });

  test("a row with a duplicate user_id is left out of the feed, so nobody's Workouts show under it", () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });
    t.db.tabs.members.push([t.userIdOf('member-a@example.com')!, 'copy@example.com', 'Copy', '', '2026-12-01']);

    expect(t.call({ action: 'feed', idToken: TOKENS.b }).items).toEqual([]);
  });

  test('afterwards, another Google account with the same email is refused', () => {
    const t = setup();
    t.call({ action: 'whoami', idToken: TOKENS.a });

    expect(t.call({ action: 'whoami', idToken: TOKENS.other_account_a })).toEqual({ ok: false, error: 'not_member' });
    expect(t.call({ action: 'whoami', idToken: TOKENS.a }).ok).toBe(true);
  });

  test('the recorded Google account is found by its id even after its address changed', () => {
    const t = setup();
    t.call({ action: 'whoami', idToken: TOKENS.a });

    expect(t.call({ action: 'whoami', idToken: TOKENS.a_new_email })).toEqual({ ok: true, displayName: 'Member A' });
  });

  test('two member rows with the same Google account id are refused', () => {
    const t = setup();
    t.call({ action: 'whoami', idToken: TOKENS.a });
    t.db.tabs.members.push(['', 'copy@example.com', 'Copy', 'sub-member-a@example.com', '2026-12-01']);

    expect(t.call({ action: 'whoami', idToken: TOKENS.a })).toEqual({ ok: false, error: 'not_member' });
  });

  test('the owner moves a member to another Google account by clearing google_sub; their history stays', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });
    t.db.tabs.members[1][MEMBER.sub] = '';

    expect(t.call({ action: 'whoami', idToken: TOKENS.other_account_a }).ok).toBe(true);
    expect(t.call({ action: 'history', idToken: TOKENS.other_account_a }).workouts.map((w: { id: string }) => w.id)).toEqual([ID.a1]);
    expect(t.call({ action: 'whoami', idToken: TOKENS.a })).toEqual({ ok: false, error: 'not_member' });
  });

  test('the owner pauses a member by clearing their email: refused and out of the feed; putting it back restores both', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });
    t.db.tabs.members[1][MEMBER.email] = '';

    expect(t.call({ action: 'whoami', idToken: TOKENS.a })).toEqual({ ok: false, error: 'not_member' });
    expect(t.call({ action: 'feed', idToken: TOKENS.b }).items).toEqual([]);

    t.db.tabs.members[1][MEMBER.email] = 'member-a@example.com';
    expect(t.call({ action: 'feed', idToken: TOKENS.b }).items.map((i: { id: string }) => i.id)).toEqual([ID.a1]);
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

describe('exercises', () => {
  test('lists the whole catalog: id, category and name', () => {
    expect(setup().call({ action: 'exercises', idToken: TOKENS.a })).toEqual({
      ok: true,
      exercises: [
        { id: ID.bench, category: 'chest', name: 'Bench press', name_ja: 'ベンチプレス' },
        { id: ID.squat, category: 'legs', name: 'Squat', name_ja: 'スクワット' },
      ],
    });
  });

  test('a row with an unknown category is left out', () => {
    const t = setup();
    t.db.tabs.exercises.push([uuid(13), 'wings', 'Flap', 'seed', '2026-12-01']);

    expect(t.call({ action: 'exercises', idToken: TOKENS.a }).exercises).toHaveLength(2);
  });

  test('adding a new name stores it for everyone, by the caller, as text', () => {
    const t = setup();

    const result = t.call({ action: 'addExercise', idToken: TOKENS.a, exercise: { id: ID.newEx, category: 'back', name: '  Lat   pulldown ' } });

    expect(result).toEqual({ ok: true, exercise: { id: ID.newEx, category: 'back', name: 'Lat pulldown' } });
    expect(t.db.tabs.exercises[3]).toEqual([ID.newEx, 'back', 'Lat pulldown', t.userIdOf('member-a@example.com'), new Date(NOW).toISOString(), '']);
    expect(t.call({ action: 'exercises', idToken: TOKENS.b }).exercises.map((e: { id: string }) => e.id)).toContain(ID.newEx);
  });

  test('a name already in that category, ignoring case and spaces, gives back the existing exercise', () => {
    const t = setup();

    const result = t.call({ action: 'addExercise', idToken: TOKENS.b, exercise: { id: ID.newEx, category: 'chest', name: 'benchpress' } });

    expect(result).toEqual({ ok: true, exercise: { id: ID.bench, category: 'chest', name: 'Bench press', name_ja: 'ベンチプレス' } });
    expect(t.db.tabs.exercises).toHaveLength(3);
  });

  test('the same name in another category is a different exercise', () => {
    const t = setup();

    expect(t.call({ action: 'addExercise', idToken: TOKENS.a, exercise: { id: ID.newEx, category: 'other', name: 'Bench press' } }).exercise.id).toBe(ID.newEx);
  });

  test.each([
    ['another category', { category: 'legs', name: 'Row' }],
    ['another name', { category: 'back', name: 'Deadlift' }],
  ])('a known id with %s is a conflict, and nothing changes', (_, other) => {
    const t = setup();
    t.call({ action: 'addExercise', idToken: TOKENS.a, exercise: { id: ID.newEx, category: 'back', name: 'Row' } });

    expect(t.call({ action: 'addExercise', idToken: TOKENS.b, exercise: { id: ID.newEx, ...other } })).toEqual({ ok: false, error: 'conflict' });
    expect(t.db.tabs.exercises).toHaveLength(4);
  });

  test('a retry of the same id gives back what was stored', () => {
    const t = setup();
    t.call({ action: 'addExercise', idToken: TOKENS.a, exercise: { id: ID.newEx, category: 'back', name: 'Row' } });

    expect(t.call({ action: 'addExercise', idToken: TOKENS.a, exercise: { id: ID.newEx, category: 'back', name: 'Row' } })).toEqual({
      ok: true,
      exercise: { id: ID.newEx, category: 'back', name: 'Row' },
    });
    expect(t.db.tabs.exercises).toHaveLength(4);
  });

  test('is written under the lock and flushed', () => {
    const t = setup();
    t.call({ action: 'whoami', idToken: TOKENS.a });
    const events: string[] = [];
    const db = { ...t.db, appendRows: (tab: string, rows: never) => { events.push(`append ${tab} (lock held: ${t.lock.held})`); t.db.appendRows(tab, rows); } };

    t.call({ action: 'addExercise', idToken: TOKENS.a, exercise: { id: ID.newEx, category: 'back', name: 'Row' } }, { db, flush: () => events.push(`flush (lock held: ${t.lock.held})`) });

    expect(events).toEqual(['append exercises (lock held: true)', 'flush (lock held: true)']);
  });

  test('names are stored as text: nothing becomes a formula', () => {
    const t = setup();
    t.call({ action: 'addExercise', idToken: TOKENS.a, exercise: { id: ID.newEx, category: 'other', name: '=HYPERLINK("x")' } });

    expect(t.db.formulas).toEqual([]);
    expect(t.db.tabs.exercises[3][2]).toBe('=HYPERLINK("x")');
  });

  test.each([
    ['no exercise', undefined],
    ['an id that is not a UUID', { id: 'x1', category: 'back', name: 'Row' }],
    ['an unknown category', { id: ID.newEx, category: 'wings', name: 'Row' }],
    ['a category like constructor', { id: ID.newEx, category: 'constructor', name: 'Row' }],
    ['an empty name', { id: ID.newEx, category: 'back', name: '   ' }],
    ['a name over 60 characters', { id: ID.newEx, category: 'back', name: 'x'.repeat(61) }],
    ['a name that is not text', { id: ID.newEx, category: 'back', name: 5 }],
  ])('%s is a bad request and writes nothing', (_, exercise) => {
    const t = setup();

    expect(t.call({ action: 'addExercise', idToken: TOKENS.a, exercise })).toEqual({ ok: false, error: 'bad_request' });
    expect(t.db.tabs.exercises).toHaveLength(3);
  });

  test('a full catalog takes no more exercises', () => {
    const t = setup();
    for (let i = 0; i < backend.LIMITS.catalog; i++) t.db.tabs.exercises.push([uuid(20000 + i), 'other', `E${i}`, 'seed', '2026-12-01']);

    expect(t.call({ action: 'addExercise', idToken: TOKENS.a, exercise: { id: ID.newEx, category: 'back', name: 'Row' } })).toEqual({ ok: false, error: 'bad_request' });
  });

  test('a Japanese name is stored, listed, and dedupes against either name', () => {
    const t = setup();
    const added = t.call({ action: 'addExercise', idToken: TOKENS.a, exercise: { id: ID.newEx, category: 'back', name: 'Deadlift', name_ja: ' デッドリフト ' } });
    expect(added).toEqual({ ok: true, exercise: { id: ID.newEx, category: 'back', name: 'Deadlift', name_ja: 'デッドリフト' } });
    expect(t.db.tabs.exercises[3][5]).toBe('デッドリフト');
    // Adding by the Japanese name alone finds the existing exercise (ベンチプレス → Bench press).
    const byJa = t.call({ action: 'addExercise', idToken: TOKENS.a, exercise: { id: uuid(20), category: 'chest', name: 'ベンチプレス' } });
    expect(byJa.exercise.id).toBe(ID.bench);
    const byJaField = t.call({ action: 'addExercise', idToken: TOKENS.a, exercise: { id: uuid(21), category: 'back', name: 'DL', name_ja: 'デッドリフト' } });
    expect(byJaField.exercise.id).toBe(ID.newEx);
    expect(t.db.tabs.exercises).toHaveLength(4);
  });

  test.each([
    ['a Japanese name over 60 characters', { id: ID.newEx, category: 'back', name: 'Row', name_ja: 'x'.repeat(61) }],
    ['a Japanese name that is not text', { id: ID.newEx, category: 'back', name: 'Row', name_ja: 5 }],
  ])('%s is a bad request and writes nothing', (_, exercise) => {
    const t = setup();
    expect(t.call({ action: 'addExercise', idToken: TOKENS.a, exercise })).toEqual({ ok: false, error: 'bad_request' });
    expect(t.db.tabs.exercises).toHaveLength(3);
  });

  test('setup upgrades an old exercises header by appending name_ja', () => {
    const db = createFakeDb({
      members: [backend.TABS.members, [uuid(800), 'a@example.com', 'A', '', '2026-12-15']],
      exercises: [['id', 'category', 'name', 'created_by', 'created_at'], [ID.bench, 'chest', 'Bench press', 'seed', '2026-12-01']],
    });
    backend.prepareDb(db, () => uuid(901));
    expect(db.tabs.exercises[0]).toEqual(backend.TABS.exercises);
    expect(db.tabs.exercises[1]).toEqual([ID.bench, 'chest', 'Bench press', 'seed', '2026-12-01']);
  });

  test('works before the tab exists, and creates it', () => {
    const t = setup();
    delete t.db.tabs.exercises;

    expect(t.call({ action: 'exercises', idToken: TOKENS.a })).toEqual({ ok: true, exercises: [] });
    expect(t.call({ action: 'addExercise', idToken: TOKENS.a, exercise: { id: ID.newEx, category: 'back', name: 'Row' } }).ok).toBe(true);
    expect(t.db.tabs.exercises[0]).toEqual(backend.TABS.exercises);
  });
});

describe('saveWorkout', () => {
  test("stores the Workout for the caller's user_id, never anyone from the body", () => {
    const t = setup();

    const result = t.call({ action: 'saveWorkout', idToken: TOKENS.a, user_id: 'someone', workout: { ...workout(ID.w1), user_id: 'someone' } });

    expect(result).toEqual({ ok: true, saved: true });
    expect(t.db.tabs.workouts[1]).toEqual([ID.w1, t.userIdOf('member-a@example.com'), '2026-12-15T13:00:00-05:00', '2026-12-15T14:10:00-05:00', '2026-12-15']);
    expect(t.db.tabs.sets.slice(1).map((row) => row.slice(1))).toEqual([
      [ID.w1, ID.bench, 1, 10, 60],
      [ID.w1, ID.squat, 2, 5, 100],
      [ID.w1, ID.bench, 3, 8, 60],
    ]);
    expect(t.db.tabs.voice_notes.slice(1).map((row) => row.slice(1))).toEqual([[ID.w1, 'felt strong', '2026-12-15T13:30:00-05:00']]);
    // Row ids are made by the backend and all differ.
    const rowIds = [...t.db.tabs.sets.slice(1), ...t.db.tabs.voice_notes.slice(1)].map((row) => row[0]);
    expect(new Set(rowIds).size).toBe(4);
  });

  test('sets and voice notes are written and flushed before the workouts row, under the lock', () => {
    const t = setup();
    t.call({ action: 'whoami', idToken: TOKENS.a });
    const events: string[] = [];
    const db = { ...t.db, appendRows: (tab: string, rows: never) => { events.push(`append ${tab}`); t.db.appendRows(tab, rows); } };

    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.w1) }, { db, flush: () => events.push(`flush (lock held: ${t.lock.held})`) });

    expect(events).toEqual(['append sets', 'append voice_notes', 'flush (lock held: true)', 'append workouts', 'flush (lock held: true)']);
  });

  test('a voice-only Workout and a sets-only Workout are both fine', () => {
    const t = setup();

    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1, { sets: [] }) }).ok).toBe(true);
    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a2, { voice_notes: [] }) }).ok).toBe(true);
  });

  test('saving the same id again by the same member writes nothing (a retry)', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.w1) });

    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.w1) })).toEqual({ ok: true, saved: false });
    expect(t.db.tabs.workouts).toHaveLength(2);
    expect(t.db.tabs.sets).toHaveLength(4);
    expect(t.db.tabs.voice_notes).toHaveLength(2);
  });

  test('an id that belongs to another member is refused, and their rows are untouched', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.w1) });

    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.b, workout: workout(ID.w1, { voice_notes: [] }) })).toEqual({ ok: false, error: 'conflict' });
    expect(t.db.tabs.workouts).toHaveLength(2);
    expect(t.db.tabs.workouts[1][1]).toBe(t.userIdOf('member-a@example.com'));
  });

  test('sets and voice notes left by an interrupted save of that id are replaced, for whoever saves it', () => {
    const t = setup();
    t.db.appendRows('sets', [[`'${uuid(50)}`, `'${ID.w1}`, `'${ID.squat}`, 1, 1, 1]]);
    t.db.appendRows('voice_notes', [[`'${uuid(51)}`, `'${ID.w1}`, "'old note", "'2026-12-15T13:00:00-05:00"]]);

    t.call({ action: 'saveWorkout', idToken: TOKENS.b, workout: workout(ID.w1) });

    expect(t.db.tabs.sets).toHaveLength(4);
    expect(t.db.tabs.voice_notes.slice(1).map((row) => row[2])).toEqual(['felt strong']);
  });

  test('every text cell is written as text: nothing becomes a formula or a date', () => {
    const t = setup();
    const risky = workout(ID.w1, { voice_notes: [{ text: '=IMPORTXML("https://example.com","//a")', created_at: '2026-12-15T13:30:00-05:00' }, { text: '+1', created_at: '2026-12-15T13:31:00-05:00' }] });

    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: risky }).ok).toBe(true);
    expect(t.db.formulas).toEqual([]);
    expect(t.db.tabs.voice_notes[1][2]).toBe('=IMPORTXML("https://example.com","//a")');
  });

  const set = (extra: Record<string, unknown> = {}) => ({ exercise_id: ID.bench, position: 1, reps: 8, weight_kg: 60, ...extra });
  const note = (extra: Record<string, unknown> = {}) => ({ text: 'ok', created_at: '2026-12-15T13:30:00-05:00', ...extra });
  test.each([
    ['no workout', undefined],
    ['an id that is not a UUID', workout('w1')],
    ['an upper-case UUID', workout('ABCDEF12-0000-4000-8000-000000000001')],
    ['a bad date', workout(ID.w1, { date: '12/15/2026' })],
    ['a bad started_at', workout(ID.w1, { started_at: 'this morning' })],
    ['a finish before the start', workout(ID.w1, { finished_at: '2026-12-15T12:59:00-05:00' })],
    ['a Workout over 12 hours', workout(ID.w1, { finished_at: '2026-12-16T01:00:01-05:00' })],
    ['a start before 2020', workout(ID.w1, { started_at: '2019-12-31T23:00:00Z', finished_at: '2019-12-31T23:30:00Z' })],
    ['a finish more than a day ahead', workout(ID.w1, { started_at: new Date(NOW + 86_400_000).toISOString(), finished_at: new Date(NOW + 86_400_000 + 1000).toISOString() })],
    ['nothing in it', workout(ID.w1, { sets: [], voice_notes: [] })],
    ['sets that are not a list', workout(ID.w1, { sets: 'x' })],
    ['more than 100 sets', workout(ID.w1, { sets: Array.from({ length: 101 }, (_, i) => set({ position: i + 1 })) })],
    ['positions not 1..N', workout(ID.w1, { sets: [set({ position: 1 }), set({ position: 3 })] })],
    ['an exercise not in the catalog', workout(ID.w1, { sets: [set({ exercise_id: uuid(77) })] })],
    ['an exercise id like constructor', workout(ID.w1, { sets: [set({ exercise_id: 'constructor' })] })],
    ['reps over 1000', workout(ID.w1, { sets: [set({ reps: 1001 })] })],
    ['reps not whole', workout(ID.w1, { sets: [set({ reps: 8.5 })] })],
    ['kg over 1000', workout(ID.w1, { sets: [set({ weight_kg: 1000.5 })] })],
    ['kg not a number', workout(ID.w1, { sets: [set({ weight_kg: '60' })] })],
    ['more than 20 voice notes', workout(ID.w1, { voice_notes: Array.from({ length: 21 }, () => note()) })],
    ['an empty voice note', workout(ID.w1, { voice_notes: [note({ text: '  ' })] })],
    ['a voice note over 2,000 characters', workout(ID.w1, { voice_notes: [note({ text: 'a'.repeat(2001) })] })],
    ['a voice note with a bad time', workout(ID.w1, { voice_notes: [note({ created_at: 'later' })] })],
  ])('%s is a bad request and writes nothing', (_, bad) => {
    const t = setup();

    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: bad })).toMatchObject({ ok: false, error: 'bad_request' });
    expect(t.db.tabs.workouts).toHaveLength(1);
    expect(t.db.tabs.sets).toHaveLength(1);
    expect(t.db.tabs.voice_notes).toHaveLength(1);
  });

  test('exactly 12 hours, 100 sets and 20 voice notes are accepted', () => {
    const t = setup();
    const full = workout(ID.w1, {
      finished_at: '2026-12-16T01:00:00-05:00',
      sets: Array.from({ length: 100 }, (_, i) => set({ position: i + 1 })),
      voice_notes: Array.from({ length: 20 }, () => note({ text: 'a'.repeat(2000) })),
    });

    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: full })).toEqual({ ok: true, saved: true });
  });

  test('works before the tabs exist, and creates them', () => {
    const t = setup();
    delete t.db.tabs.workouts;
    delete t.db.tabs.sets;
    delete t.db.tabs.voice_notes;

    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.w1) }).ok).toBe(true);
    expect(t.db.tabs.voice_notes[0]).toEqual(backend.TABS.voice_notes);
  });
});

const card = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  date: '2026-12-15',
  started_at: '2026-12-15T13:00:00-05:00',
  finished_at: '2026-12-15T14:10:00-05:00',
  sets: [
    { exercise_id: ID.bench, exercise: 'Bench press', exercise_ja: 'ベンチプレス', category: 'chest', position: 1, reps: 10, weight_kg: 60 },
    { exercise_id: ID.squat, exercise: 'Squat', exercise_ja: 'スクワット', category: 'legs', position: 2, reps: 5, weight_kg: 100 },
    { exercise_id: ID.bench, exercise: 'Bench press', exercise_ja: 'ベンチプレス', category: 'chest', position: 3, reps: 8, weight_kg: 60 },
  ],
  voice_notes: [{ text: 'felt strong', created_at: '2026-12-15T13:30:00-05:00' }],
  kudos: [],
  comments: [],
  ...extra,
});

describe('history', () => {
  test("returns only the caller's own Workouts as cards, newest first", () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1, { started_at: '2026-12-14T13:00:00-05:00', finished_at: '2026-12-14T14:00:00-05:00', date: '2026-12-14' }) });
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a2) });
    t.call({ action: 'saveWorkout', idToken: TOKENS.b, workout: workout(ID.b1) });

    const result = t.call({ action: 'history', idToken: TOKENS.a });

    expect(result.workouts.map((w: { id: string }) => w.id)).toEqual([ID.a2, ID.a1]);
    expect(result.workouts[0]).toEqual(card(ID.a2));
  });

  test('sets come back in position order and voice notes in time order, however the rows are sorted', () => {
    const t = setup();
    t.call({
      action: 'saveWorkout',
      idToken: TOKENS.a,
      workout: workout(ID.w1, { voice_notes: [{ text: 'second', created_at: '2026-12-15T13:40:00-05:00' }, { text: 'first', created_at: '2026-12-15T13:20:00-05:00' }] }),
    });
    t.db.tabs.sets = [t.db.tabs.sets[0], ...t.db.tabs.sets.slice(1).reverse()];

    const [w] = t.call({ action: 'history', idToken: TOKENS.a }).workouts;

    expect(w.sets.map((s: { position: number }) => s.position)).toEqual([1, 2, 3]);
    expect(w.voice_notes.map((n: { text: string }) => n.text)).toEqual(['first', 'second']);
  });

  test('sets and voice notes with no workouts row (an interrupted save) are left out', () => {
    const t = setup();
    t.db.appendRows('sets', [[`'${uuid(50)}`, `'${ID.orphan}`, `'${ID.bench}`, 1, 1, 1]]);

    expect(t.call({ action: 'history', idToken: TOKENS.a })).toEqual({ ok: true, workouts: [] });
  });

  test('an exercise missing from the catalog shows as "Exercise"', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.w1) });
    t.db.tabs.exercises = t.db.tabs.exercises.filter((row) => row[0] !== ID.squat);
    t.cache.remove('catalog:v1');

    expect(t.call({ action: 'history', idToken: TOKENS.a }).workouts[0].sets[1]).toMatchObject({ exercise_id: ID.squat, exercise: 'Exercise', category: 'other' });
  });

  test('works with tabs not created yet', () => {
    const t = setup();
    for (const tab of ['workouts', 'sets', 'voice_notes', 'exercises']) delete t.db.tabs[tab];

    expect(t.call({ action: 'history', idToken: TOKENS.a })).toEqual({ ok: true, workouts: [] });
  });
});

describe('feed', () => {
  function withWorkouts() {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1, { started_at: '2026-12-15T10:00:00-05:00', finished_at: '2026-12-15T11:00:00-05:00' }) });
    t.call({ action: 'saveWorkout', idToken: TOKENS.b, workout: workout(ID.b1, { started_at: '2026-12-15T12:00:00-05:00', finished_at: '2026-12-15T12:30:00-05:00', sets: [] }) });
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a2, { date: '2026-12-14', started_at: '2026-12-14T19:00:00-05:00', finished_at: '2026-12-14T20:00:00-05:00' }) });
    return t;
  }

  test("everyone's Workouts, newest start first, by display name, with 'isYou', and no emails or user ids", () => {
    const t = withWorkouts();
    const result = t.call({ action: 'feed', idToken: TOKENS.a });

    expect(result.items.map((i: { id: string; author: string; isYou: boolean }) => [i.id, i.author, i.isYou])).toEqual([
      [ID.b1, 'Member B', false],
      [ID.a1, 'Member A', true],
      [ID.a2, 'Member A', true],
    ]);
    expect(result.items[1]).toMatchObject({ ...card(ID.a1, { started_at: '2026-12-15T10:00:00-05:00', finished_at: '2026-12-15T11:00:00-05:00' }), author: 'Member A', isYou: true });
    const text = JSON.stringify(result);
    expect(text).not.toMatch(/@example\.com/i);
    expect(text).not.toContain(String(t.userIdOf('member-a@example.com')));
    expect(result.nextCursor).toBeNull();
  });

  test('only current members are shown; a removed member leaves the feed but their rows stay', () => {
    const t = withWorkouts();
    t.db.tabs.members = t.db.tabs.members.filter((row) => !String(row[MEMBER.email]).toLowerCase().includes('member-b'));

    expect(t.call({ action: 'feed', idToken: TOKENS.a }).items.map((i: { id: string }) => i.id)).toEqual([ID.a1, ID.a2]);
    expect(t.db.tabs.workouts).toHaveLength(4);
  });

  test('pages with a cursor: no item twice, none missed, and the cursor reads back what it wrote', () => {
    const t = withWorkouts();

    const first = t.call({ action: 'feed', idToken: TOKENS.a, limit: 2 });
    const second = t.call({ action: 'feed', idToken: TOKENS.a, limit: 2, cursor: first.nextCursor });

    expect(first.items.map((i: { id: string }) => i.id)).toEqual([ID.b1, ID.a1]);
    expect(first.nextCursor).toBe(`${Date.parse('2026-12-15T10:00:00-05:00')}|${ID.a1}`);
    expect(second.items.map((i: { id: string }) => i.id)).toEqual([ID.a2]);
    expect(second.nextCursor).toBeNull();
  });

  test('Workouts starting at the same moment page by id, with none missed', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a2) });

    const first = t.call({ action: 'feed', idToken: TOKENS.a, limit: 1 });
    const second = t.call({ action: 'feed', idToken: TOKENS.a, limit: 1, cursor: first.nextCursor });

    expect([first.items[0].id, second.items[0].id].sort()).toEqual([ID.a1, ID.a2]);
  });

  test('at most 50 per page, and a bad cursor is a bad request', () => {
    const t = setup();
    for (let i = 0; i < 55; i++) {
      const start = new Date(NOW - (i + 1) * 3_600_000).toISOString();
      t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(uuid(100 + i), { started_at: start, finished_at: start }) });
    }

    const page = t.call({ action: 'feed', idToken: TOKENS.a, limit: 500 });
    expect(page.items).toHaveLength(50);
    expect(page.nextCursor).not.toBeNull();
    expect(t.call({ action: 'feed', idToken: TOKENS.a, cursor: 'x|y|z' })).toEqual({ ok: false, error: 'bad_request' });
  });
});

describe('the Apps Script entry points', () => {
  test('setup creates the missing tabs with their headers, and gives each member a user_id', () => {
    const db = createFakeDb({ members: [backend.TABS.members, ['', 'friend@example.com', 'Friend', '', '2026-12-15'], [uuid(800), 'other@example.com', 'Other', '', '2026-12-15']] });
    let n = 0;

    backend.prepareDb(db, () => uuid(900 + ++n));

    expect(Object.keys(db.tabs).sort()).toEqual(['badge_unlocks', 'comments', 'communities', 'community_events', 'exercises', 'follows', 'group_members', 'group_sessions', 'groups', 'kudos', 'mcp_tokens', 'member_profiles', 'members', 'notification_prefs', 'notifications', 'partner_progress', 'pets', 'push_subscriptions', 'sets', 'training_plans', 'voice_notes', 'workouts']);
    expect(db.tabs.workouts).toEqual([['id', 'user_id', 'started_at', 'finished_at', 'date']]);
    expect(db.tabs.members.slice(1).map((row) => row[0])).toEqual([uuid(901), uuid(800)]);
  });

  test('setup reports duplicate and non-canonical user_ids, by row', () => {
    const db = createFakeDb({
      members: [
        backend.TABS.members,
        [uuid(800), 'a@example.com', 'A', '', '2026-12-15'],
        [uuid(800), 'b@example.com', 'B', '', '2026-12-15'],
        ['not-an-id', 'c@example.com', 'C', '', '2026-12-15'],
      ],
    });

    expect(() => backend.prepareDb(db, () => uuid(901))).toThrow(/rows 2, 3.*row 4/s);
  });

  test('the tabs are the approved ones', () => {
    expect(backend.TABS).toEqual({
      members: ['user_id', 'email', 'display_name', 'google_sub', 'joined_at'],
      exercises: ['id', 'category', 'name', 'created_by', 'created_at', 'name_ja'],
      workouts: ['id', 'user_id', 'started_at', 'finished_at', 'date'],
      sets: ['id', 'workout_id', 'exercise_id', 'position', 'reps', 'weight_kg'],
      voice_notes: ['id', 'workout_id', 'text', 'created_at'],
      kudos: ['workout_id', 'member_id', 'emoji', 'created_at'],
      comments: ['id', 'workout_id', 'member_id', 'body', 'created_at'],
      notifications: ['id', 'recipient_id', 'actor_id', 'type', 'workout_id', 'message', 'read', 'created_at'],
      notification_prefs: ['member_id', 'enabled', 'friend_activity', 'kudos', 'comments', 'updated_at', 'language', 'partner_nudges'],
      pets: ['user_id', 'species', 'name', 'updated_at'],
      mcp_tokens: ['id', 'user_id', 'label', 'token_hash', 'scopes', 'created_at', 'expires_at', 'revoked_at', 'last_used_at'],
      badge_unlocks: ['user_id', 'kind', 'item_id', 'unlocked_at'],
      member_profiles: ['user_id', 'weight_kg', 'height_cm', 'age_bracket', 'region', 'bio', 'hobbies', 'visibility_json', 'updated_at'],
      follows: ['follower_id', 'following_id', 'created_at'],
      groups: ['id', 'name', 'created_by', 'created_at'],
      group_members: ['group_id', 'user_id', 'joined_at'],
      group_sessions: ['id', 'group_id', 'title', 'date', 'time', 'location', 'created_by', 'rsvps_json', 'created_at'],
      communities: ['id', 'name', 'description', 'visibility', 'host_id', 'member_ids_json', 'invited_ids_json', 'created_at', 'admin_ids_json'],
      community_events: ['id', 'community_id', 'title', 'description', 'date', 'time', 'location', 'visibility', 'host_id', 'invited_ids_json', 'rsvps_json', 'created_at'],
      push_subscriptions: ['user_id', 'endpoint', 'p256dh', 'auth', 'user_agent', 'created_at', 'updated_at'],
      training_plans: ['id', 'user_id', 'title', 'notes', 'exercises_json', 'source', 'created_at', 'updated_at'],
      partner_progress: ['user_id', 'species', 'xp', 'active_skin', 'updated_at'],
    });
  });

  test('parsing the POST body: text/plain JSON, size limited', () => {
    expect(backend.parseBody({ postData: { contents: '{"action":"whoami"}' } })).toEqual({ action: 'whoami' });
    expect(backend.parseBody({ postData: { contents: 'not json' } })).toBeNull();
    expect(backend.parseBody({})).toBeNull();
    expect(backend.parseBody({ postData: { contents: JSON.stringify({ x: 'a'.repeat(300000) }) } })).toBeNull();
  });
});

test('the app and the backend have the same categories, in the same order', () => {
  expect(backend.CATEGORIES).toEqual(CATEGORIES.map((c) => c.id));
});

test('the app checks the same limits as the backend', () => {
  const { WORKOUT_LIMITS } = require('../../packages/domain/src/limits');
  expect(WORKOUT_LIMITS).toEqual({
    hours: backend.LIMITS.workoutHours,
    sets: backend.LIMITS.sets,
    voiceNotes: backend.LIMITS.voiceNotes,
    voiceNoteChars: backend.LIMITS.voiceNoteChars,
    reps: backend.LIMITS.reps,
    kg: backend.LIMITS.kg,
    exerciseNameChars: backend.LIMITS.exerciseNameChars,
  });
});

test('setup refuses tabs left from an earlier version, so no data lands in the wrong columns', () => {
  const db = createFakeDb({ members: [['email', 'display_name', 'joined_at', 'google_sub'], ['friend@example.com', 'Friend', '2026-12-12', '']] });

  expect(() => backend.prepareDb(db, () => 'id')).toThrow(/members/);
  expect(db.tabs.members[1][0]).toBe('friend@example.com');
});

describe('the sheet grid', () => {
  test('a tab whose grid is full grows before an append, under the lock', () => {
    const t = setup();
    t.call({ action: 'whoami', idToken: TOKENS.a });
    for (const tab of ['sets', 'voice_notes', 'workouts', 'exercises']) t.db.maxRows[tab] = t.db.tabs[tab].length;
    let grownWithLock = true;
    const db = { ...t.db, addRows: (tab: string, count: number) => { grownWithLock &&= t.lock.held; t.db.addRows(tab, count); } };

    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.w1) }, { db })).toEqual({ ok: true, saved: true });
    expect(t.call({ action: 'addExercise', idToken: TOKENS.a, exercise: { id: ID.newEx, category: 'back', name: 'Row' } }, { db }).ok).toBe(true);
    expect(t.db.tabs.sets).toHaveLength(4);
    expect(grownWithLock).toBe(true);
  });

  test('the fake refuses rows past its grid, as Sheets does', () => {
    const db = createFakeDb({ sets: [backend.TABS.sets] });
    db.maxRows.sets = 1;

    expect(() => db.appendRows('sets', [['x']])).toThrow(/grid/);
  });
});

describe('session tokens', () => {
  const sessionDeps = (now: () => number) => ({
    sessionSecret: 'test-session-secret',
    encodeBase64Url: (text: string) => Buffer.from(text, 'utf8').toString('base64url'),
    hmacSha256Base64Url: (text: string, secret: string) => createHmac('sha256', secret).update(text).digest('base64url'),
    nowMs: now,
  });

  test('whoami issues a 30-day session token that works after the Google token expires without calling tokeninfo', () => {
    let now = NOW;
    const t = setup();
    const s = sessionDeps(() => now);

    const who = t.call({ action: 'whoami', idToken: TOKENS.a }, s);
    expect(who.ok).toBe(true);
    expect(who.sessionToken).toMatch(/^rp1\./);
    expect(who.sessionExpiresAt).toBe(NOW + 30 * 24 * 60 * 60 * 1000);
    expect(t.tokens.calls).toBe(1);

    // 29 days later: Google's 1-hour ID token is long expired, but the session token still works.
    now = NOW + 29 * 24 * 60 * 60 * 1000;
    const hist = t.call({ action: 'history', idToken: who.sessionToken }, s);
    expect(hist.ok).toBe(true);
    expect(t.tokens.calls).toBe(1);
  });

  test('tampered, expired, or removed-member session tokens are refused', () => {
    let now = NOW;
    const t = setup();
    const s = sessionDeps(() => now);

    const who = t.call({ action: 'whoami', idToken: TOKENS.a }, s);
    const tampered = `${who.sessionToken}x`;
    expect(t.call({ action: 'history', idToken: tampered }, s)).toEqual({ ok: false, error: 'unauthenticated' });

    // Removed member is still refused immediately even with a valid session token.
    t.db.deleteRows('members', (row) => String(row[1]).toLowerCase() === 'member-a@example.com');
    expect(t.call({ action: 'history', idToken: who.sessionToken }, s)).toEqual({ ok: false, error: 'not_member' });

    // Expired after 30 days.
    now = NOW + 30 * 24 * 60 * 60 * 1000 + 1000;
    expect(t.call({ action: 'history', idToken: who.sessionToken }, s)).toEqual({ ok: false, error: 'unauthenticated' });
  });
});

describe('Gemini voice-to-sets parsing', () => {
  test('converts voice notes to sets using catalog and creates missing exercises', () => {
    const t = setup();
    const geminiDeps = {
      geminiApiKey: 'test-gemini-key',
      fetchGemini: () => ({
        status: 200,
        body: JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify([
                      { exercise_id: ID.bench, exercise_name: 'Bench press', category: 'chest', reps: 10, weight_kg: 61.2 },
                      { exercise_id: null, exercise_name: 'Pull-up', category: 'back', reps: 12, weight_kg: 0 },
                    ]),
                  },
                ],
              },
            },
          ],
        }),
      }),
    };

    const res = t.call(
      {
        action: 'saveWorkout',
        idToken: TOKENS.a,
        workout: {
          id: ID.w1,
          date: '2026-12-15',
          started_at: '2026-12-15T19:00:00-05:00',
          finished_at: '2026-12-15T19:30:00-05:00',
          sets: [],
          voice_notes: [{ text: 'Bench press 135 lb 10 reps, Pull-up 12 reps', created_at: '2026-12-15T19:10:00-05:00' }],
        },
      },
      geminiDeps,
    );
    expect(res).toEqual({ ok: true, saved: true });
    // Only the existing catalog exercise (Bench press) is saved; unknown exercises are skipped, never auto-created.
    expect(t.db.tabs.sets).toHaveLength(2);
    expect(t.db.tabs.voice_notes).toHaveLength(2);
    expect(t.db.tabs.exercises.some((r) => r[2] === 'Pull-up')).toBe(false);
  });

  test('saves voice notes normally when Gemini fails or returns invalid JSON', () => {
    const t = setup();
    const res = t.call(
      {
        action: 'saveWorkout',
        idToken: TOKENS.a,
        workout: {
          id: ID.w1,
          date: '2026-12-15',
          started_at: '2026-12-15T19:00:00-05:00',
          finished_at: '2026-12-15T19:30:00-05:00',
          sets: [],
          voice_notes: [{ text: 'Bench press 60kg 10 reps', created_at: '2026-12-15T19:10:00-05:00' }],
        },
      },
      { geminiApiKey: 'test-gemini-key', fetchGemini: () => ({ status: 500, body: 'error' }) },
    );
    expect(res).toEqual({ ok: true, saved: true });
    expect(t.db.tabs.sets).toHaveLength(1);
    expect(t.db.tabs.voice_notes).toHaveLength(2);
  });
});

describe('transcribeVoice', () => {
  test('sends the clip to Gemini and returns the transcript', () => {
    const t = setup();
    const seen: unknown[] = [];
    const res = t.call(
      { action: 'transcribeVoice', idToken: TOKENS.a, audioBase64: 'AAAA', mimeType: 'audio/mp4', language: 'ja-JP' },
      {
        geminiApiKey: 'test-gemini-key',
        fetchGeminiAudio: (prompt: string, audioBase64: string, mimeType: string) => {
          seen.push(prompt, audioBase64, mimeType);
          return {
            status: 200,
            body: JSON.stringify({ candidates: [{ content: { parts: [{ text: ' ベンチプレス60キロ10回 ' }] } }] }),
          };
        },
      },
    );
    expect(res).toEqual({ ok: true, text: 'ベンチプレス60キロ10回' });
    expect(seen[1]).toBe('AAAA');
    expect(seen[2]).toBe('audio/mp4');
  });

  test('rejects bad mime type and reports missing key', () => {
    const t = setup();
    expect(
      t.call({ action: 'transcribeVoice', idToken: TOKENS.a, audioBase64: 'AAAA', mimeType: 'text/html', language: 'ja-JP' }),
    ).toEqual({ ok: false, error: 'bad_request' });
    expect(
      t.call({ action: 'transcribeVoice', idToken: TOKENS.a, audioBase64: 'AAAA', mimeType: 'audio/mp4', language: 'ja-JP' }),
    ).toEqual({ ok: false, error: 'transcription_unavailable' });
  });
});

describe('convertVoiceNotes', () => {
  const geminiOk = (items: unknown[]) => ({
    status: 200,
    body: JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(items) }] } }],
    }),
  });

  test('rejects invalid workoutId and workouts not owned by the caller', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1, { sets: [] }) });

    expect(t.call({ action: 'convertVoiceNotes', idToken: TOKENS.a, workoutId: 'not-a-uuid' })).toEqual({ ok: false, error: 'bad_request' });
    expect(t.call({ action: 'convertVoiceNotes', idToken: TOKENS.a, workoutId: ID.w1 })).toEqual({ ok: false, error: 'not_found' });
    expect(t.call({ action: 'convertVoiceNotes', idToken: TOKENS.b, workoutId: ID.a1 })).toEqual({ ok: false, error: 'not_found' });
  });

  test('converts past voice notes to existing catalog sets outside the lock without creating new exercises', () => {
    const t = setup();
    t.call({
      action: 'saveWorkout',
      idToken: TOKENS.a,
      workout: workout(ID.a1, {
        sets: [],
        voice_notes: [{ text: 'Bench press 60kg 10 reps, Unknown typo 12 reps', created_at: '2026-12-15T13:30:00-05:00' }],
      }),
    });

    let geminiCalls = 0;
    let lockHeldDuringGemini = false;
    const res = t.call(
      { action: 'convertVoiceNotes', idToken: TOKENS.a, workoutId: ID.a1 },
      {
        geminiApiKey: 'test-gemini-key',
        fetchGemini: () => {
          geminiCalls += 1;
          lockHeldDuringGemini = t.lock.held;
          return geminiOk([
            { exercise_id: ID.bench, reps: 10, weight_kg: 60 },
            { exercise_id: null, exercise_name: 'Unknown typo', category: 'back', reps: 12, weight_kg: 0 },
          ]);
        },
      },
    );

    expect(res).toEqual({ ok: true, converted: 1 });
    expect(geminiCalls).toBe(1);
    expect(lockHeldDuringGemini).toBe(false);
    expect(t.db.tabs.sets).toHaveLength(2);
    expect(t.db.tabs.exercises.some((r) => r[2] === 'Unknown typo')).toBe(false);

    const hist = t.call({ action: 'history', idToken: TOKENS.a });
    expect(hist.workouts[0].sets).toHaveLength(1);
    expect(hist.workouts[0].sets.map((s: any) => s.exercise)).toEqual(['Bench press']);
  });

  test('is idempotent when workout already has sets or has no voice notes', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a2, { voice_notes: [] }) });

    let geminiCalls = 0;
    const deps = {
      geminiApiKey: 'test-gemini-key',
      fetchGemini: () => {
        geminiCalls += 1;
        return geminiOk([{ exercise_id: ID.bench, exercise_name: 'Bench press', category: 'chest', reps: 10, weight_kg: 60 }]);
      },
    };

    expect(t.call({ action: 'convertVoiceNotes', idToken: TOKENS.a, workoutId: ID.a1 }, deps)).toEqual({ ok: true, converted: 0 });
    expect(t.call({ action: 'convertVoiceNotes', idToken: TOKENS.a, workoutId: ID.a2 }, deps)).toEqual({ ok: true, converted: 0 });
    expect(geminiCalls).toBe(0);
    expect(t.db.tabs.sets).toHaveLength(7);
  });

  test('returns 0 and writes nothing when Gemini key is missing or Gemini fails', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1, { sets: [] }) });

    expect(t.call({ action: 'convertVoiceNotes', idToken: TOKENS.a, workoutId: ID.a1 })).toEqual({ ok: true, converted: 0 });
    expect(
      t.call(
        { action: 'convertVoiceNotes', idToken: TOKENS.a, workoutId: ID.a1 },
        { geminiApiKey: 'test-gemini-key', fetchGemini: () => ({ status: 500, body: 'error' }) },
      ),
    ).toEqual({ ok: true, converted: 0 });
    expect(t.db.tabs.sets).toHaveLength(1);
  });

  test('backfillVoiceNotes converts all past workouts with voice notes and 0 sets', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1, { sets: [] }) });
    t.call({ action: 'saveWorkout', idToken: TOKENS.b, workout: workout(ID.b1) });
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a2, { voice_notes: [] }) });

    let geminiCalls = 0;
    const summary = backend.backfillVoiceNotes({
      ...t.deps,
      geminiApiKey: 'test-gemini-key',
      fetchGemini: () => {
        geminiCalls += 1;
        return geminiOk([{ exercise_id: ID.bench, exercise_name: 'Bench press', category: 'chest', reps: 8, weight_kg: 70 }]);
      },
    });

    expect(summary).toEqual({ workouts: 1, converted: 1 });
    expect(geminiCalls).toBe(1);
    expect(t.db.tabs.sets).toHaveLength(8);
  });
});

describe('deleteWorkout', () => {
  test('deletes own workout rows from workouts, sets, and voice_notes under lock and flushes', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });
    t.call({ action: 'saveWorkout', idToken: TOKENS.b, workout: workout(ID.b1) });
    const flushesBefore = t.db.flushes;

    let lockHeldDuringDelete = false;
    const origDeleteRows = t.db.deleteRows.bind(t.db);
    t.db.deleteRows = ((tab: string, matches: (row: any[]) => boolean) => {
      if (tab === 'workouts') lockHeldDuringDelete = t.lock.held;
      origDeleteRows(tab, matches);
    }) as typeof t.db.deleteRows;

    expect(t.call({ action: 'deleteWorkout', idToken: TOKENS.a, workoutId: ID.a1 })).toEqual({ ok: true, deleted: true });
    expect(lockHeldDuringDelete).toBe(true);
    expect(t.db.flushes).toBeGreaterThan(flushesBefore);

    expect(t.call({ action: 'history', idToken: TOKENS.a }).workouts).toEqual([]);
    expect(t.call({ action: 'history', idToken: TOKENS.b }).workouts).toHaveLength(1);
    // Only header + member B's 3 sets and 1 voice note remain.
    expect(t.db.tabs.workouts).toHaveLength(2);
    expect(t.db.tabs.sets).toHaveLength(4);
    expect(t.db.tabs.voice_notes).toHaveLength(2);
  });

  test('rejects invalid workoutId with bad_request and writes nothing', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });

    for (const workoutId of [undefined, null, 123, 'not-a-uuid', '00000000-0000-4000-8000-00000000000A']) {
      expect(t.call({ action: 'deleteWorkout', idToken: TOKENS.a, workoutId })).toEqual({ ok: false, error: 'bad_request' });
    }
    expect(t.db.tabs.workouts).toHaveLength(2);
    expect(t.db.tabs.sets).toHaveLength(4);
  });

  test('enforces ownership and rejects missing or other-member workouts with not_found', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });

    expect(t.call({ action: 'deleteWorkout', idToken: TOKENS.b, workoutId: ID.a1 })).toEqual({ ok: false, error: 'not_found' });
    expect(t.call({ action: 'deleteWorkout', idToken: TOKENS.a, workoutId: ID.a2 })).toEqual({ ok: false, error: 'not_found' });
    expect(t.db.tabs.workouts).toHaveLength(2);
    expect(t.db.tabs.sets).toHaveLength(4);
    expect(t.db.tabs.voice_notes).toHaveLength(2);
  });
});

describe('updateWorkoutSets', () => {
  test('replaces own workout sets under lock, flushes, and preserves voice notes and other workouts', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });
    t.call({ action: 'saveWorkout', idToken: TOKENS.b, workout: workout(ID.b1) });
    const flushesBefore = t.db.flushes;

    const newSets = [
      { exercise_id: ID.squat, position: 1, reps: 8, weight_kg: 110 },
      { exercise_id: ID.bench, position: 2, reps: 12, weight_kg: 50 },
    ];
    expect(t.call({ action: 'updateWorkoutSets', idToken: TOKENS.a, workoutId: ID.a1, sets: newSets })).toEqual({ ok: true, updated: true });
    expect(t.db.flushes).toBeGreaterThan(flushesBefore);

    const histA = t.call({ action: 'history', idToken: TOKENS.a });
    expect(histA.workouts[0].sets).toEqual([
      { exercise_id: ID.squat, exercise: 'Squat', exercise_ja: 'スクワット', category: 'legs', position: 1, reps: 8, weight_kg: 110 },
      { exercise_id: ID.bench, exercise: 'Bench press', exercise_ja: 'ベンチプレス', category: 'chest', position: 2, reps: 12, weight_kg: 50 },
    ]);
    expect(histA.workouts[0].voice_notes).toEqual([{ text: 'felt strong', created_at: '2026-12-15T13:30:00-05:00' }]);
    // Member B's 3 sets are untouched.
    expect(t.call({ action: 'history', idToken: TOKENS.b }).workouts[0].sets).toHaveLength(3);
  });

  test('enforces ownership and rejects missing or other-member workouts with not_found', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });
    const newSets = [{ exercise_id: ID.bench, position: 1, reps: 12, weight_kg: 70 }];

    expect(t.call({ action: 'updateWorkoutSets', idToken: TOKENS.b, workoutId: ID.a1, sets: newSets })).toEqual({ ok: false, error: 'not_found' });
    expect(t.call({ action: 'updateWorkoutSets', idToken: TOKENS.a, workoutId: ID.a2, sets: newSets })).toEqual({ ok: false, error: 'not_found' });
    expect(t.call({ action: 'history', idToken: TOKENS.a }).workouts[0].sets).toHaveLength(3);
  });

  test('rejects invalid workoutId, invalid sets, and unknown catalog exercises without modifying rows', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });

    const invalidCases: Array<{ workoutId?: unknown; sets?: unknown }> = [
      { workoutId: 'bad-id', sets: [] },
      { workoutId: ID.a1, sets: 'not-an-array' },
      { workoutId: ID.a1, sets: Array.from({ length: backend.LIMITS.sets + 1 }, (_, i) => ({ exercise_id: ID.bench, position: i + 1, reps: 10, weight_kg: 60 })) },
      { workoutId: ID.a1, sets: [{ exercise_id: ID.bench, position: 2, reps: 10, weight_kg: 60 }] },
      { workoutId: ID.a1, sets: [{ exercise_id: ID.bench, position: 1, reps: 0, weight_kg: 60 }] },
      { workoutId: ID.a1, sets: [{ exercise_id: ID.bench, position: 1, reps: 10.5, weight_kg: 60 }] },
      { workoutId: ID.a1, sets: [{ exercise_id: ID.bench, position: 1, reps: backend.LIMITS.reps + 1, weight_kg: 60 }] },
      { workoutId: ID.a1, sets: [{ exercise_id: ID.bench, position: 1, reps: 10, weight_kg: -1 }] },
      { workoutId: ID.a1, sets: [{ exercise_id: ID.bench, position: 1, reps: 10, weight_kg: backend.LIMITS.kg + 1 }] },
      { workoutId: ID.a1, sets: [{ exercise_id: uuid(999), position: 1, reps: 10, weight_kg: 60 }] },
    ];

    for (const c of invalidCases) {
      expect(t.call({ action: 'updateWorkoutSets', idToken: TOKENS.a, workoutId: c.workoutId, sets: c.sets })).toMatchObject({ ok: false, error: 'bad_request' });
    }
    expect(t.call({ action: 'history', idToken: TOKENS.a }).workouts[0].sets).toHaveLength(3);
  });
});

describe('kudos and comments', () => {
  test('toggleReaction auto-creates kudos tab, rejects self-reaction and invalid emoji, and toggles/switches per member', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });
    expect(t.db.tabs.kudos).toBeUndefined();

    // Self-reaction is refused.
    expect(t.call({ action: 'toggleReaction', idToken: TOKENS.a, workoutId: ID.a1, emoji: '🔥' })).toEqual({ ok: false, error: 'bad_request' });
    // Invalid emoji or workoutId is refused.
    expect(t.call({ action: 'toggleReaction', idToken: TOKENS.b, workoutId: ID.a1, emoji: '🚀' })).toEqual({ ok: false, error: 'bad_request' });
    expect(t.call({ action: 'toggleReaction', idToken: TOKENS.b, workoutId: 'bad', emoji: '🔥' })).toEqual({ ok: false, error: 'bad_request' });
    expect(t.call({ action: 'toggleReaction', idToken: TOKENS.b, workoutId: ID.a2, emoji: '🔥' })).toEqual({ ok: false, error: 'not_found' });

    // Member B reacts with 🔥.
    expect(t.call({ action: 'toggleReaction', idToken: TOKENS.b, workoutId: ID.a1, emoji: '🔥' })).toEqual({ ok: true, active: true, emoji: '🔥' });
    expect(t.db.tabs.kudos).toHaveLength(2);

    // Tapping a different emoji switches the reaction (still 1 row for B).
    expect(t.call({ action: 'toggleReaction', idToken: TOKENS.b, workoutId: ID.a1, emoji: '💪' })).toEqual({ ok: true, active: true, emoji: '💪' });
    expect(t.db.tabs.kudos).toHaveLength(2);

    // Feed for B shows isYou: true on B's reaction; History for A shows isYou: false on B's reaction.
    const feedB = t.call({ action: 'feed', idToken: TOKENS.b });
    expect(feedB.items[0].kudos).toEqual([
      { emoji: '💪', author: 'Member B', isYou: true, created_at: new Date(NOW).toISOString() },
    ]);
    const histA = t.call({ action: 'history', idToken: TOKENS.a });
    expect(histA.workouts[0].kudos).toEqual([
      { emoji: '💪', author: 'Member B', isYou: false, created_at: new Date(NOW).toISOString() },
    ]);

    // Tapping the same emoji again removes the reaction.
    expect(t.call({ action: 'toggleReaction', idToken: TOKENS.b, workoutId: ID.a1, emoji: '💪' })).toEqual({ ok: true, active: false, emoji: null });
    expect(t.db.tabs.kudos).toHaveLength(1);
    expect(t.call({ action: 'feed', idToken: TOKENS.b }).items[0].kudos).toEqual([]);
  });

  test('addComment validates body, enforces 50-comment limit, and attaches comments to feed and history', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });
    expect(t.db.tabs.comments).toBeUndefined();

    expect(t.call({ action: 'addComment', idToken: TOKENS.b, workoutId: ID.a1, body: '   ' })).toEqual({ ok: false, error: 'bad_request' });
    expect(t.call({ action: 'addComment', idToken: TOKENS.b, workoutId: ID.a1, body: 'x'.repeat(281) })).toEqual({ ok: false, error: 'bad_request' });
    expect(t.call({ action: 'addComment', idToken: TOKENS.b, workoutId: ID.a2, body: 'hi' })).toEqual({ ok: false, error: 'not_found' });

    const added = t.call({ action: 'addComment', idToken: TOKENS.b, workoutId: ID.a1, body: '  Great session!  ' });
    expect(added.ok).toBe(true);
    expect(added.comment).toMatchObject({
      workout_id: ID.a1,
      author: 'Member B',
      isYou: true,
      body: 'Great session!',
    });

    const histA = t.call({ action: 'history', idToken: TOKENS.a });
    expect(histA.workouts[0].comments).toHaveLength(1);
    expect(histA.workouts[0].comments[0]).toMatchObject({
      id: added.comment.id,
      workout_id: ID.a1,
      author: 'Member B',
      isYou: false,
      body: 'Great session!',
    });

    // Fill up to 50 comments, then the 51st is rejected.
    for (let i = 1; i < 50; i += 1) {
      expect(t.call({ action: 'addComment', idToken: TOKENS.a, workoutId: ID.a1, body: `c${i}` }).ok).toBe(true);
    }
    expect(t.call({ action: 'addComment', idToken: TOKENS.a, workoutId: ID.a1, body: 'one too many' })).toEqual({ ok: false, error: 'bad_request' });
  });

  test('deleteComment allows comment author or workout owner, and rejects others', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });
    t.call({ action: 'saveWorkout', idToken: TOKENS.b, workout: workout(ID.b1) });

    // Third member C.
    const cClaims = claims('member-c@example.com');
    const tokenC = jwt(cClaims);
    t.tokens.claimsByToken[tokenC] = cClaims;
    t.db.appendRows('members', [['', 'member-c@example.com', 'Member C', '', '2026-12-01']]);

    const c1 = t.call({ action: 'addComment', idToken: TOKENS.b, workoutId: ID.a1, body: 'by B on A' }).comment;
    const c2 = t.call({ action: 'addComment', idToken: TOKENS.b, workoutId: ID.a1, body: 'also by B on A' }).comment;

    // Member C (neither author nor workout owner) cannot delete.
    expect(t.call({ action: 'deleteComment', idToken: tokenC, commentId: c1.id })).toEqual({ ok: false, error: 'not_found' });
    expect(t.call({ action: 'deleteComment', idToken: TOKENS.b, commentId: 'bad-id' })).toEqual({ ok: false, error: 'bad_request' });

    // Comment author (B) can delete c1.
    expect(t.call({ action: 'deleteComment', idToken: TOKENS.b, commentId: c1.id })).toEqual({ ok: true, deleted: true });
    // Workout owner (A) can delete c2.
    expect(t.call({ action: 'deleteComment', idToken: TOKENS.a, commentId: c2.id })).toEqual({ ok: true, deleted: true });
    expect(t.call({ action: 'history', idToken: TOKENS.a }).workouts[0].comments).toEqual([]);
  });

  test('deleteWorkout cascade-deletes kudos and comments for that workout only', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });
    t.call({ action: 'saveWorkout', idToken: TOKENS.b, workout: workout(ID.b1) });

    t.call({ action: 'toggleReaction', idToken: TOKENS.b, workoutId: ID.a1, emoji: '🔥' });
    t.call({ action: 'toggleReaction', idToken: TOKENS.a, workoutId: ID.b1, emoji: '👏' });
    t.call({ action: 'addComment', idToken: TOKENS.b, workoutId: ID.a1, body: 'nice' });
    t.call({ action: 'addComment', idToken: TOKENS.a, workoutId: ID.b1, body: 'keep going' });

    expect(t.call({ action: 'deleteWorkout', idToken: TOKENS.a, workoutId: ID.a1 })).toEqual({ ok: true, deleted: true });
    expect(t.db.tabs.kudos).toHaveLength(2);
    expect(t.db.tabs.comments).toHaveLength(2);
    expect(t.call({ action: 'feed', idToken: TOKENS.b }).items).toHaveLength(1);
    expect(t.call({ action: 'feed', idToken: TOKENS.b }).items[0].id).toBe(ID.b1);
    expect(t.call({ action: 'feed', idToken: TOKENS.b }).items[0].kudos).toHaveLength(1);
    expect(t.call({ action: 'feed', idToken: TOKENS.b }).items[0].comments).toHaveLength(1);
  });
});
describe('in-app notifications and prefs', () => {
  test('getNotificationPrefs defaults all to true and updateNotificationPrefs persists changes', () => {
    const t = setup();
    expect(t.call({ action: 'getNotificationPrefs', idToken: TOKENS.a })).toEqual({
      ok: true,
      prefs: { enabled: true, friend_activity: true, kudos: true, comments: true, language: 'en-US', partner_nudges: true },
    });

    expect(t.call({ action: 'updateNotificationPrefs', idToken: TOKENS.a, enabled: true, friend_activity: 'yes', kudos: true, comments: true })).toEqual({
      ok: false,
      error: 'bad_request',
    });

    const updated = { enabled: true, friend_activity: false, kudos: true, comments: false, language: 'ja-JP', partner_nudges: false };
    expect(t.call({ action: 'updateNotificationPrefs', idToken: TOKENS.a, ...updated })).toEqual({
      ok: true,
      prefs: updated,
    });
    expect(t.call({ action: 'getNotificationPrefs', idToken: TOKENS.a })).toEqual({
      ok: true,
      prefs: updated,
    });
  });

  test('dispatches localized push banners and enforces partner nudge inactivity and cooldown (#178)', () => {
    const sent: Array<{ url: string; secret: string; body: any }> = [];
    const baseNow = NOW;
    let now = baseNow;
    const t = setup();
    const pushDeps = {
      pushWorkerUrl: 'https://push.example.com',
      pushDispatchSecret: 'dispatch-secret',
      nowMs: () => now,
      fetchPush: (url: string, secret: string, body: any) => {
        sent.push({ url, secret, body });
        return { status: 200, body: JSON.stringify({ ok: true, sent: 1, goneEndpoints: [] }) };
      },
    };
    t.call({ action: 'whoami', idToken: TOKENS.a }, pushDeps);
    t.call({ action: 'whoami', idToken: TOKENS.b }, pushDeps);

    // Member B uses Japanese, Member A uses English
    t.call(
      {
        action: 'updateNotificationPrefs',
        idToken: TOKENS.b,
        enabled: true,
        friend_activity: true,
        kudos: true,
        comments: true,
        language: 'ja-JP',
        partner_nudges: true,
      },
      pushDeps,
    );
    t.call(
      {
        action: 'savePushSubscription',
        idToken: TOKENS.a,
        endpoint: 'https://fcm.googleapis.com/a',
        p256dh: 'key-a',
        auth: 'auth-a',
      },
      pushDeps,
    );
    t.call(
      {
        action: 'savePushSubscription',
        idToken: TOKENS.b,
        endpoint: 'https://fcm.googleapis.com/b',
        p256dh: 'key-b',
        auth: 'auth-b',
      },
      pushDeps,
    );
    t.call({ action: 'savePet', idToken: TOKENS.b, species: 'shiba', name: 'Mochi' }, pushDeps);

    // A logs a workout -> B receives Japanese banner
    t.call(
      {
        action: 'saveWorkout',
        idToken: TOKENS.a,
        workout: {
          ...workout(ID.a1),
          started_at: new Date(baseNow).toISOString(),
          finished_at: new Date(baseNow).toISOString(),
          date: '2026-12-28',
        },
      },
      pushDeps,
    );
    expect(sent).toHaveLength(1);
    expect(sent[0].body.payload.body).toBe('Member Aさんがワークアウトを記録しました');

    // Unauthorized dispatchPartnerNudges is refused
    expect(t.call({ action: 'dispatchPartnerNudges', secret: 'wrong' }, pushDeps)).toEqual({ ok: false, error: 'unauthorized' });

    // Authorized dispatchPartnerNudges nudges only Member B (Member A just worked out)
    sent.length = 0;
    const res1 = t.call({ action: 'dispatchPartnerNudges', secret: 'dispatch-secret' }, pushDeps);
    expect(res1).toEqual({ ok: true, nudged: 1 });
    expect(sent).toHaveLength(1);
    expect(sent[0].body.payload.body).toBe('Mochiが一緒にトレーニングしたがってるよ！💪');

    // Immediate re-run respects 3-day anti-spam cooldown
    sent.length = 0;
    expect(t.call({ action: 'dispatchPartnerNudges', secret: 'dispatch-secret' }, pushDeps)).toEqual({ ok: true, nudged: 0 });
    expect(sent).toHaveLength(0);

    // After 4 days, both A and B are eligible; A gets default partner name "Roku" in English
    now = baseNow + 4 * 24 * 60 * 60 * 1000;
    sent.length = 0;
    expect(t.call({ action: 'dispatchPartnerNudges', secret: 'dispatch-secret' }, pushDeps)).toEqual({ ok: true, nudged: 2 });
    const bodies = sent.map((s) => s.body.payload.body).sort();
    expect(bodies).toEqual([
      'Mochiが一緒にトレーニングしたがってるよ！💪',
      'Roku misses lifting with you! 💪',
    ]);
  });

  test('saveWorkout notifies other active members (never self) and respects friend_activity: false', () => {
    const t = setup(); t.call({ action: 'whoami', idToken: TOKENS.b });
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });

    const aList = t.call({ action: 'listNotifications', idToken: TOKENS.a });
    const bList = t.call({ action: 'listNotifications', idToken: TOKENS.b });
    expect(aList.notifications).toEqual([]);
    expect(aList.unread_count).toBe(0);
    expect(bList.notifications).toHaveLength(1);
    expect(bList.notifications[0].type).toBe('friend_activity');
    expect(bList.notifications[0].workout_id).toBe(ID.a1);
    expect(bList.unread_count).toBe(1);

    t.call({ action: 'updateNotificationPrefs', idToken: TOKENS.b, enabled: true, friend_activity: false, kudos: true, comments: true });
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a2) });
    expect(t.call({ action: 'listNotifications', idToken: TOKENS.b }).notifications).toHaveLength(1);
  });

  test('toggleReaction notifies workout owner on add (not on toggle off) and respects kudos: false', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });

    t.call({ action: 'toggleReaction', idToken: TOKENS.b, workoutId: ID.a1, emoji: '🔥' });
    let aList = t.call({ action: 'listNotifications', idToken: TOKENS.a });
    expect(aList.notifications).toHaveLength(1);
    expect(aList.notifications[0].type).toBe('kudos');
    expect(aList.notifications[0].workout_id).toBe(ID.a1);

    // Toggle off should not notify.
    t.call({ action: 'toggleReaction', idToken: TOKENS.b, workoutId: ID.a1, emoji: '🔥' });
    aList = t.call({ action: 'listNotifications', idToken: TOKENS.a });
    expect(aList.notifications).toHaveLength(1);

    // Respect kudos: false.
    t.call({ action: 'updateNotificationPrefs', idToken: TOKENS.a, enabled: true, friend_activity: true, kudos: false, comments: true });
    t.call({ action: 'toggleReaction', idToken: TOKENS.b, workoutId: ID.a1, emoji: '👏' });
    expect(t.call({ action: 'listNotifications', idToken: TOKENS.a }).notifications).toHaveLength(1);
  });

  test('addComment notifies workout owner (not self) and respects comments: false', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });

    // Self comment should not notify.
    t.call({ action: 'addComment', idToken: TOKENS.a, workoutId: ID.a1, body: 'self note' });
    expect(t.call({ action: 'listNotifications', idToken: TOKENS.a }).notifications).toHaveLength(0);

    // Friend comment notifies owner.
    t.call({ action: 'addComment', idToken: TOKENS.b, workoutId: ID.a1, body: 'nice lift!' });
    const aList = t.call({ action: 'listNotifications', idToken: TOKENS.a });
    expect(aList.notifications).toHaveLength(1);
    expect(aList.notifications[0].type).toBe('comments');
    expect(aList.notifications[0].workout_id).toBe(ID.a1);

    // Respect comments: false.
    t.call({ action: 'updateNotificationPrefs', idToken: TOKENS.a, enabled: true, friend_activity: true, kudos: true, comments: false });
    t.call({ action: 'addComment', idToken: TOKENS.b, workoutId: ID.a1, body: 'muted comment' });
    expect(t.call({ action: 'listNotifications', idToken: TOKENS.a }).notifications).toHaveLength(1);
  });

  test('master enabled: false suppresses all notifications', () => {
    const t = setup();
    t.call({ action: 'updateNotificationPrefs', idToken: TOKENS.a, enabled: false, friend_activity: true, kudos: true, comments: true });
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });
    t.call({ action: 'saveWorkout', idToken: TOKENS.b, workout: workout(ID.b1) });
    t.call({ action: 'toggleReaction', idToken: TOKENS.b, workoutId: ID.a1, emoji: '🔥' });
    t.call({ action: 'addComment', idToken: TOKENS.b, workoutId: ID.a1, body: 'hey' });

    expect(t.call({ action: 'listNotifications', idToken: TOKENS.a })).toEqual({ ok: true, notifications: [], unread_count: 0 });
  });

  test('listNotifications returns latest items and accurate unread_count isolated per user', () => {
    const t = setup(); t.call({ action: 'whoami', idToken: TOKENS.b });
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });
    t.call({ action: 'toggleReaction', idToken: TOKENS.b, workoutId: ID.a1, emoji: '🔥' });
    t.call({ action: 'addComment', idToken: TOKENS.b, workoutId: ID.a1, body: 'great job' });

    const aList = t.call({ action: 'listNotifications', idToken: TOKENS.a });
    const bList = t.call({ action: 'listNotifications', idToken: TOKENS.b });
    expect(aList.notifications).toHaveLength(2);
    expect(aList.unread_count).toBe(2);
    expect(bList.notifications).toHaveLength(1);
    expect(bList.notifications[0].type).toBe('friend_activity');
    expect(bList.unread_count).toBe(1);
  });

  test('markNotificationsRead marks specified IDs or all for caller only', () => {
    const t = setup(); t.call({ action: 'whoami', idToken: TOKENS.b });
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });
    t.call({ action: 'toggleReaction', idToken: TOKENS.b, workoutId: ID.a1, emoji: '🔥' });
    t.call({ action: 'addComment', idToken: TOKENS.b, workoutId: ID.a1, body: 'awesome' });

    const aList = t.call({ action: 'listNotifications', idToken: TOKENS.a });
    const bList = t.call({ action: 'listNotifications', idToken: TOKENS.b });
    const firstA = aList.notifications[0].id;
    const onlyB = bList.notifications[0].id;

    // Cannot mark another member's notification.
    expect(t.call({ action: 'markNotificationsRead', idToken: TOKENS.a, ids: [onlyB] })).toEqual({ ok: true, updated: 0 });
    expect(t.call({ action: 'listNotifications', idToken: TOKENS.b }).unread_count).toBe(1);

    // Invalid UUID rejected.
    expect(t.call({ action: 'markNotificationsRead', idToken: TOKENS.a, ids: ['bad-id'] })).toEqual({ ok: false, error: 'bad_request' });

    // Mark single ID.
    expect(t.call({ action: 'markNotificationsRead', idToken: TOKENS.a, ids: [firstA] })).toEqual({ ok: true, updated: 1 });
    expect(t.call({ action: 'listNotifications', idToken: TOKENS.a }).unread_count).toBe(1);

    // Mark remaining with all: true.
    expect(t.call({ action: 'markNotificationsRead', idToken: TOKENS.a, all: true })).toEqual({ ok: true, updated: 1 });
    expect(t.call({ action: 'listNotifications', idToken: TOKENS.a }).unread_count).toBe(0);
    // B's notification remains unread.
    expect(t.call({ action: 'listNotifications', idToken: TOKENS.b }).unread_count).toBe(1);
  });
});

describe('pets', () => {
  test('getPet auto-creates pets tab and returns null when none saved', () => {
    const t = setup();
    expect(t.db.tabs.pets).toBeUndefined();
    expect(t.call({ action: 'getPet', idToken: TOKENS.a })).toEqual({ ok: true, pet: null });
    expect(t.db.tabs.pets).toHaveLength(1);
  });

  test('savePet validates species and name, upserts per user, and persists', () => {
    const t = setup();
    expect(t.call({ action: 'savePet', idToken: TOKENS.a, species: 'dragon', name: 'Roku' })).toEqual({ ok: false, error: 'bad_request' });
    expect(t.call({ action: 'savePet', idToken: TOKENS.a, species: 'shiba', name: '   ' })).toEqual({ ok: false, error: 'bad_request' });
    expect(t.call({ action: 'savePet', idToken: TOKENS.a, species: 'shiba', name: 'x'.repeat(25) })).toEqual({ ok: false, error: 'bad_request' });

    expect(t.call({ action: 'savePet', idToken: TOKENS.a, species: 'shiba', name: '  Roku  ' })).toEqual({
      ok: true,
      pet: { species: 'shiba', name: 'Roku' },
    });
    expect(t.call({ action: 'getPet', idToken: TOKENS.a })).toEqual({
      ok: true,
      pet: { species: 'shiba', name: 'Roku', skin: 'classic' },
    });

    // Updating replaces the existing row instead of duplicating.
    expect(t.call({ action: 'savePet', idToken: TOKENS.a, species: 'cat', name: 'Mochi' })).toEqual({
      ok: true,
      pet: { species: 'cat', name: 'Mochi' },
    });
    expect(t.db.tabs.pets).toHaveLength(2);
    expect(t.call({ action: 'getPet', idToken: TOKENS.b })).toEqual({ ok: true, pet: null });
  });

  test('feed attaches authorPet with computed level when author has a pet', () => {
    const t = setup();
    t.call({ action: 'savePet', idToken: TOKENS.a, species: 'bear', name: 'Kuma' });
    // 1 workout with 10 sets => 50 + 50 = 100 XP => Level 2
    const w = workout(ID.a1);
    w.sets = Array.from({ length: 10 }, (_, i) => ({ exercise_id: ID.bench, position: i + 1, reps: 8, weight_kg: 60 }));
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: w });
    t.call({ action: 'saveWorkout', idToken: TOKENS.b, workout: workout(ID.b1) });

    const feed = t.call({ action: 'feed', idToken: TOKENS.b });
    const itemA = feed.items.find((i: any) => i.id === ID.a1);
    const itemB = feed.items.find((i: any) => i.id === ID.b1);
    expect(itemA.authorPet).toEqual({ species: 'bear', name: 'Kuma', level: 2, skin: 'classic' });
    expect(itemB.authorPet).toBeUndefined();
  });
});

describe('badge_unlocks', () => { test('getBadgeUnlocks auto-creates badge_unlocks tab and returns empty maps when none saved', () => { const t = setup(); expect(t.db.tabs.badge_unlocks).toBeUndefined(); expect(t.call({ action: 'getBadgeUnlocks', idToken: TOKENS.a })).toEqual({ ok: true, unlocks: { badges: {}, companions: {} } }); expect(t.db.tabs.badge_unlocks).toHaveLength(1); }); test('syncBadgeUnlocks validates IDs, merges idempotently, preserves earliest timestamp, and isolates users', () => { const t = setup(); expect(t.call({ action: 'syncBadgeUnlocks', idToken: TOKENS.a, badges: ['nope'], companions: [] })).toEqual({ ok: false, error: 'bad_request' }); expect(t.call({ action: 'syncBadgeUnlocks', idToken: TOKENS.a, badges: [], companions: ['dragon'] })).toEqual({ ok: false, error: 'bad_request' }); expect(t.call({ action: 'syncBadgeUnlocks', idToken: TOKENS.a, badges: 'first_workout' })).toEqual({ ok: false, error: 'bad_request' }); const first = t.call({ action: 'syncBadgeUnlocks', idToken: TOKENS.a, badges: ['first_workout'], companions: ['fox'] }); expect(first.ok).toBe(true); const firstBadgeTs = first.unlocks.badges.first_workout; const firstFoxTs = first.unlocks.companions.fox; expect(typeof firstBadgeTs).toBe('string'); expect(typeof firstFoxTs).toBe('string'); expect(t.db.tabs.badge_unlocks).toHaveLength(3); const second = t.call({ action: 'syncBadgeUnlocks', idToken: TOKENS.a, badges: ['first_workout', 'workouts_5'], companions: ['fox'] }); expect(second.ok).toBe(true); expect(second.unlocks.badges.first_workout).toBe(firstBadgeTs); expect(second.unlocks.companions.fox).toBe(firstFoxTs); expect(typeof second.unlocks.badges.workouts_5).toBe('string'); expect(t.db.tabs.badge_unlocks).toHaveLength(4); expect(t.call({ action: 'getBadgeUnlocks', idToken: TOKENS.b })).toEqual({ ok: true, unlocks: { badges: {}, companions: {} } }); }); });
describe('member_profiles', () => { test('getMemberProfile auto-creates member_profiles tab and returns all-private defaults for self', () => { const t = setup(); expect(t.db.tabs.member_profiles).toBeUndefined(); expect(t.call({ action: 'getMemberProfile', idToken: TOKENS.a })).toEqual({ ok: true, isSelf: true, displayName: 'Member A', profile: { weightKg: null, heightCm: null, ageBracket: '', region: '', bio: '', hobbies: '', visibility: { weightKg: 'private', heightCm: 'private', ageBracket: 'private', region: 'private', bio: 'private', hobbies: 'private' } } }); expect(t.db.tabs.member_profiles).toHaveLength(1); }); test('updateMyProfile sanitizes bounds, strips PII, upserts per user, and filters friend visibility', () => { const t = setup(); const updated = t.call({ action: 'updateMyProfile', idToken: TOKENS.a, profile: { weightKg: 72.44, heightCm: 999, ageBracket: '20-29', region: '  Toronto  ', bio: 'Morning lifter', hobbies: 'Running, climbing', visibility: { weightKg: 'private', heightCm: 'private', ageBracket: 'friends', region: 'friends', bio: 'public', hobbies: 'friends' }, email: 'secret@example.com', google_sub: 'sub-999' } }); expect(updated.ok).toBe(true); expect(updated.profile.weightKg).toBe(72.4); expect(updated.profile.heightCm).toBeNull(); expect(updated.profile.region).toBe('Toronto'); expect(updated.profile.visibility.bio).toBe('private'); expect(updated.profile).not.toHaveProperty('email'); expect(updated.profile).not.toHaveProperty('google_sub'); const selfRes = t.call({ action: 'getMemberProfile', idToken: TOKENS.a }); expect(selfRes.isSelf).toBe(true); expect(selfRes.profile.weightKg).toBe(72.4); expect(selfRes.profile.visibility.region).toBe('friends'); const memberAId = String(t.userIdOf('member-a@example.com')); const friendRes = t.call({ action: 'getMemberProfile', idToken: TOKENS.b, userId: memberAId }); expect(friendRes).toEqual({ ok: true, isSelf: false, displayName: 'Member A', profile: { ageBracket: '20-29', region: 'Toronto', hobbies: 'Running, climbing' } }); expect(t.call({ action: 'getMemberProfile', idToken: TOKENS.b, userId: '00000000-0000-4000-8000-000000000099' })).toEqual({ ok: false, error: 'not_found' }); t.call({ action: 'updateMyProfile', idToken: TOKENS.a, profile: { region: 'Vancouver', visibility: { region: 'friends' } } }); expect(t.db.tabs.member_profiles).toHaveLength(2); }); });
describe('community_graph', () => { test('getCommunityState auto-creates tabs and returns empty arrays', () => { const t = setup(); const res = t.call({ action: 'getCommunityState', idToken: TOKENS.a }); expect(res).toEqual({ ok: true, state: { followingIds: [], followerIds: [], following: [], followers: [], groups: [], sessions: [] } }); expect(t.db.tabs.follows).toEqual([backend.TABS.follows]); expect(t.db.tabs.groups).toEqual([backend.TABS.groups]); expect(t.db.tabs.group_members).toEqual([backend.TABS.group_members]); expect(t.db.tabs.group_sessions).toEqual([backend.TABS.group_sessions]); }); test('toggleFollow accepts display names and getCommunityState returns them in state.following', () => { const t = setup(); t.call({ action: 'getCommunityState', idToken: TOKENS.a }); t.call({ action: 'getCommunityState', idToken: TOKENS.b }); const bId = String(t.userIdOf('member-b@example.com')); expect(t.call({ action: 'toggleFollow', idToken: TOKENS.a, targetUserId: 'Member A' })).toEqual({ ok: false, error: 'bad_request' }); const followRes = t.call({ action: 'toggleFollow', idToken: TOKENS.a, targetUserId: '  member b  ' }); expect(followRes).toEqual({ ok: true, following: true, followingIds: [bId], followerIds: [], followingNames: ['Member B'], followerNames: [] }); const stateRes = t.call({ action: 'getCommunityState', idToken: TOKENS.a }); expect(stateRes.ok).toBe(true); expect(stateRes.state.following).toEqual(['Member B']); expect(stateRes.state.followingIds).toEqual([bId]); const unfollowRes = t.call({ action: 'toggleFollow', idToken: TOKENS.a, targetUserId: 'Member B' }); expect(unfollowRes).toEqual({ ok: true, following: false, followingIds: [], followerIds: [], followingNames: [], followerNames: [] }); }); test('toggleFollow adds and removes cleanly and rejects invalid targets', () => { const t = setup(); t.call({ action: 'getCommunityState', idToken: TOKENS.a }); t.call({ action: 'getCommunityState', idToken: TOKENS.b }); const aId = String(t.userIdOf('member-a@example.com')); const bId = String(t.userIdOf('member-b@example.com')); expect(t.call({ action: 'toggleFollow', idToken: TOKENS.a, targetUserId: aId })).toEqual({ ok: false, error: 'bad_request' }); expect(t.call({ action: 'toggleFollow', idToken: TOKENS.a, targetUserId: 'non-existent-id' })).toEqual({ ok: false, error: 'not_found' }); expect(t.call({ action: 'toggleFollow', idToken: TOKENS.a, targetUserId: bId })).toEqual({ ok: true, following: true, followingIds: [bId], followerIds: [], followingNames: ['Member B'], followerNames: [] }); expect(t.call({ action: 'toggleFollow', idToken: TOKENS.a, targetUserId: bId })).toEqual({ ok: true, following: false, followingIds: [], followerIds: [], followingNames: [], followerNames: [] }); }); test('createGymGroup requires mutual follow and persists sessions and RSVPs without leaking PII', () => { const t = setup(); t.call({ action: 'getCommunityState', idToken: TOKENS.a }); t.call({ action: 'getCommunityState', idToken: TOKENS.b }); const aId = String(t.userIdOf('member-a@example.com')); const bId = String(t.userIdOf('member-b@example.com')); t.call({ action: 'toggleFollow', idToken: TOKENS.a, targetUserId: bId }); expect(t.call({ action: 'createGymGroup', idToken: TOKENS.a, name: 'Morning Crew', memberIds: [bId] })).toEqual({ ok: false, error: 'mutual_required' }); t.call({ action: 'toggleFollow', idToken: TOKENS.b, targetUserId: aId }); const grpRes = t.call({ action: 'createGymGroup', idToken: TOKENS.a, name: 'Morning Crew', memberIds: [bId] }); expect(grpRes.ok).toBe(true); expect(grpRes.group.name).toBe('Morning Crew'); expect(grpRes.group.memberIds).toEqual([bId]); expect(grpRes.group.createdBy).toBe(aId); const sesRes = t.call({ action: 'scheduleGroupSession', idToken: TOKENS.a, groupId: grpRes.group.id, title: 'Leg Day', date: '2026-12-27', time: '07:00', location: 'Main Gym' }); expect(sesRes.ok).toBe(true); expect(sesRes.session.rsvps).toEqual({ [aId]: 'going' }); const rsvpRes = t.call({ action: 'setSessionRsvp', idToken: TOKENS.b, sessionId: sesRes.session.id, status: 'maybe' }); expect(rsvpRes.ok).toBe(true); expect(rsvpRes.session.rsvps).toEqual({ [aId]: 'going', [bId]: 'maybe' }); const stateRes = t.call({ action: 'getCommunityState', idToken: TOKENS.b }); expect(stateRes.ok).toBe(true); const serialized = JSON.stringify(stateRes.state); expect(serialized).not.toContain('@example.com'); expect(serialized).not.toContain('google_sub'); expect(stateRes.state.groups).toHaveLength(1); expect(stateRes.state.sessions).toHaveLength(1); expect(stateRes.state.sessions[0].rsvps).toEqual({ [aId]: 'going', [bId]: 'maybe' });
    expect(stateRes.state.groups[0].memberNames).toEqual(['Member B']);
    expect(stateRes.state.groups[0].createdByIsYou).toBe(false);
    expect(stateRes.state.sessions[0].rsvpNames).toEqual({ 'Member A': 'going', 'Member B': 'maybe' });
  });

  test('createGymGroup accepts display names as well as UUIDs', () => {
    const t = setup();
    t.call({ action: 'getCommunityState', idToken: TOKENS.a });
    t.call({ action: 'getCommunityState', idToken: TOKENS.b });
    const aId = String(t.userIdOf('member-a@example.com'));
    const bId = String(t.userIdOf('member-b@example.com'));
    t.call({ action: 'toggleFollow', idToken: TOKENS.a, targetUserId: bId });
    t.call({ action: 'toggleFollow', idToken: TOKENS.b, targetUserId: aId });

    const grpRes = t.call({
      action: 'createGymGroup',
      idToken: TOKENS.a,
      name: 'Display Name Squad',
      memberIds: ['  member b  '],
    });
    expect(grpRes.ok).toBe(true);
    expect(grpRes.group.memberIds).toEqual([bId]);
    expect(grpRes.group.memberNames).toEqual(['Member B']);
    expect(grpRes.group.createdBy).toBe(aId);
    expect(grpRes.group.createdByIsYou).toBe(true);

    const unknownRes = t.call({
      action: 'createGymGroup',
      idToken: TOKENS.a,
      name: 'Ghost Squad',
      memberIds: ['No Such Member'],
    });
    expect(unknownRes).toEqual({ ok: false, error: 'not_found' });
  });

  test('deleteGymGroup cascades members and sessions for creator only', () => {
    const t = setup();
    t.call({ action: 'getCommunityState', idToken: TOKENS.a });
    t.call({ action: 'getCommunityState', idToken: TOKENS.b });
    const aId = String(t.userIdOf('member-a@example.com'));
    const bId = String(t.userIdOf('member-b@example.com'));
    t.call({ action: 'toggleFollow', idToken: TOKENS.a, targetUserId: bId });
    t.call({ action: 'toggleFollow', idToken: TOKENS.b, targetUserId: aId });

    const grpRes = t.call({ action: 'createGymGroup', idToken: TOKENS.a, name: 'Delete Me', memberIds: [bId] });
    expect(grpRes.ok).toBe(true);
    const sesRes = t.call({
      action: 'scheduleGroupSession',
      idToken: TOKENS.a,
      groupId: grpRes.group.id,
      title: 'Push Day',
      date: '2026-12-28',
      time: '08:00',
      location: 'Main Gym',
    });
    expect(sesRes.ok).toBe(true);

    expect(t.call({ action: 'deleteGymGroup', idToken: TOKENS.a, groupId: 'non-existent' })).toEqual({
      ok: false,
      error: 'not_found',
    });
    expect(t.call({ action: 'deleteGymGroup', idToken: TOKENS.b, groupId: grpRes.group.id })).toEqual({
      ok: false,
      error: 'forbidden',
    });
    expect(t.call({ action: 'deleteGymGroup', idToken: TOKENS.a, groupId: grpRes.group.id })).toEqual({
      ok: true,
      deleted: true,
    });

    const stateA = t.call({ action: 'getCommunityState', idToken: TOKENS.a });
    expect(stateA.ok).toBe(true);
    expect(stateA.state.groups).toEqual([]);
    expect(stateA.state.sessions).toEqual([]);
    expect(t.db.tabs.group_members.slice(1)).toEqual([]);
    expect(t.db.tabs.group_sessions.slice(1)).toEqual([]);
  });

  test('scheduleGroupSession notifies other group members and skips creator and opted-out users', () => {
    const t = setup();
    t.call({ action: 'getCommunityState', idToken: TOKENS.a });
    t.call({ action: 'getCommunityState', idToken: TOKENS.b });
    const aId = String(t.userIdOf('member-a@example.com'));
    const bId = String(t.userIdOf('member-b@example.com'));

    t.call({ action: 'toggleFollow', idToken: TOKENS.a, targetUserId: bId });
    t.call({ action: 'toggleFollow', idToken: TOKENS.b, targetUserId: aId });
    const grpRes = t.call({ action: 'createGymGroup', idToken: TOKENS.a, name: 'TEST', memberIds: [bId] });
    expect(grpRes.ok).toBe(true);

    // Clear prior follow notifications so assertions check only the session invite.
    t.db.tabs.notifications = [backend.TABS.notifications];

    const sesRes = t.call({
      action: 'scheduleGroupSession',
      idToken: TOKENS.a,
      groupId: grpRes.group.id,
      title: 'Leg Day',
      date: '2027-01-05',
      time: '19:00',
      location: 'Downtown Gym',
    });
    expect(sesRes.ok).toBe(true);

    const aNotifs = t.call({ action: 'listNotifications', idToken: TOKENS.a });
    const bNotifs = t.call({ action: 'listNotifications', idToken: TOKENS.b });
    expect(aNotifs.notifications).toHaveLength(0);
    expect(bNotifs.notifications).toHaveLength(1);
    expect(bNotifs.notifications[0].type).toBe('group_session_invited');
    expect(bNotifs.notifications[0].actor_id).toBe(aId);
    expect(bNotifs.notifications[0].message).toContain('Leg Day');
    expect(bNotifs.notifications[0].message).toContain('TEST');

    // Opt out of friend_activity and verify a second session does not notify member B.
    t.call({ action: 'updateNotificationPrefs', idToken: TOKENS.b, enabled: true, friend_activity: false, kudos: true, comments: true });
    t.call({
      action: 'scheduleGroupSession',
      idToken: TOKENS.a,
      groupId: grpRes.group.id,
      title: 'Push Day',
      date: '2027-01-06',
      time: '18:00',
    });
    expect(t.call({ action: 'listNotifications', idToken: TOKENS.b }).notifications).toHaveLength(1);
  });
});
describe('open_communities', () => {
  test('getCommunitiesState auto-creates communities and community_events tabs and returns empty arrays', () => {
    const t = setup();
    const res = t.call({ action: 'getCommunitiesState', idToken: TOKENS.a });
    expect(res).toEqual({
      ok: true,
      state: { communities: [], events: [] },
      viewerId: String(t.userIdOf('member-a@example.com')),
      memberDisplayMap: {},
    });
    expect(t.db.tabs.communities).toEqual([backend.TABS.communities]);
    expect(t.db.tabs.community_events).toEqual([backend.TABS.community_events]);
  });

  test('non-mutual member can join and leave public community without any follow relationship', () => {
    const t = setup();
    t.call({ action: 'getCommunitiesState', idToken: TOKENS.a });
    t.call({ action: 'getCommunitiesState', idToken: TOKENS.b });
    const aId = String(t.userIdOf('member-a@example.com'));
    const bId = String(t.userIdOf('member-b@example.com'));

    const created = t.call({
      action: 'createCommunity',
      idToken: TOKENS.a,
      name: 'Open Runners',
      description: 'Public running group',
      visibility: 'public',
    });
    expect(created.ok).toBe(true);
    expect(created.community.hostId).toBe(aId);
    expect(created.community.memberIds).toEqual([aId]);

    const joined = t.call({ action: 'joinCommunity', idToken: TOKENS.b, communityId: created.community.id });
    expect(joined.ok).toBe(true);
    expect(joined.community.memberIds).toEqual([aId, bId].sort());

    const left = t.call({ action: 'leaveCommunity', idToken: TOKENS.b, communityId: created.community.id });
    expect(left.ok).toBe(true);
    expect(left.community.memberIds).toEqual([aId]);
  });

  test('public and closed events enforce host invite and RSVP visibility without leaking PII', () => {
    const t = setup();
    t.call({ action: 'getCommunitiesState', idToken: TOKENS.a });
    t.call({ action: 'getCommunitiesState', idToken: TOKENS.b });
    const aId = String(t.userIdOf('member-a@example.com'));
    const bId = String(t.userIdOf('member-b@example.com'));

    const com = t.call({
      action: 'createCommunity',
      idToken: TOKENS.a,
      name: 'City Lifters',
      visibility: 'public',
    });
    expect(com.ok).toBe(true);

    const pubEvt = t.call({
      action: 'createCommunityEvent',
      idToken: TOKENS.a,
      communityId: com.community.id,
      title: 'Open Squat Meet',
      date: '2026-12-28',
      time: '08:00',
      location: 'Downtown Gym',
      visibility: 'public',
    });
    expect(pubEvt.ok).toBe(true);
    const pubRsvp = t.call({
      action: 'rsvpCommunityEvent',
      idToken: TOKENS.b,
      eventId: pubEvt.event.id,
      status: 'going',
    });
    expect(pubRsvp.ok).toBe(true);
    expect(pubRsvp.event.rsvps).toEqual({ [aId]: 'going', [bId]: 'going' });

    const closedEvt = t.call({
      action: 'createCommunityEvent',
      idToken: TOKENS.a,
      communityId: com.community.id,
      title: 'Invite Only Session',
      date: '2026-12-29',
      time: '19:00',
      location: 'Private Studio',
      visibility: 'closed',
    });
    expect(closedEvt.ok).toBe(true);
    expect(t.call({
      action: 'rsvpCommunityEvent',
      idToken: TOKENS.b,
      eventId: closedEvt.event.id,
      status: 'going',
    })).toEqual({ ok: false, error: 'forbidden' });

    expect(t.call({
      action: 'inviteToCommunityEvent',
      idToken: TOKENS.b,
      eventId: closedEvt.event.id,
      inviteeId: bId,
    })).toEqual({ ok: false, error: 'forbidden' });

    const invited = t.call({
      action: 'inviteToCommunityEvent',
      idToken: TOKENS.a,
      eventId: closedEvt.event.id,
      inviteeId: bId,
    });
    expect(invited.ok).toBe(true);
    expect(invited.event.invitedIds).toEqual([bId]);

    const closedRsvp = t.call({
      action: 'rsvpCommunityEvent',
      idToken: TOKENS.b,
      eventId: closedEvt.event.id,
      status: 'maybe',
    });
    expect(closedRsvp.ok).toBe(true);
    expect(closedRsvp.event.rsvps).toEqual({ [aId]: 'going', [bId]: 'maybe' });

    const stateRes = t.call({ action: 'getCommunitiesState', idToken: TOKENS.b });
    expect(stateRes.ok).toBe(true);
    const serialized = JSON.stringify(stateRes.state);
    expect(serialized).not.toContain('@example.com');
    expect(serialized).not.toContain('google_sub');
  });

  test('deleteCommunity allows only host to delete community and its events', () => {
    const t = setup();
    t.call({ action: 'getCommunitiesState', idToken: TOKENS.a });
    t.call({ action: 'getCommunitiesState', idToken: TOKENS.b });

    const com = t.call({
      action: 'createCommunity',
      idToken: TOKENS.a,
      name: 'Temp Club',
      visibility: 'public',
    });
    expect(com.ok).toBe(true);
    const otherCom = t.call({
      action: 'createCommunity',
      idToken: TOKENS.a,
      name: 'Keep Club',
      visibility: 'public',
    });
    expect(otherCom.ok).toBe(true);

    const evt = t.call({
      action: 'createCommunityEvent',
      idToken: TOKENS.a,
      communityId: com.community.id,
      title: 'Temp Event',
      date: '2026-12-28',
      time: '09:00',
      visibility: 'public',
    });
    expect(evt.ok).toBe(true);
    const keepEvt = t.call({
      action: 'createCommunityEvent',
      idToken: TOKENS.a,
      communityId: otherCom.community.id,
      title: 'Keep Event',
      date: '2026-12-29',
      time: '09:00',
      visibility: 'public',
    });
    expect(keepEvt.ok).toBe(true);

    expect(
      t.call({ action: 'deleteCommunity', idToken: TOKENS.b, communityId: com.community.id }),
    ).toEqual({ ok: false, error: 'forbidden' });

    expect(
      t.call({ action: 'deleteCommunity', idToken: TOKENS.a, communityId: 'does-not-exist' }),
    ).toEqual({ ok: false, error: 'not_found' });

    expect(
      t.call({ action: 'deleteCommunity', idToken: TOKENS.a, communityId: com.community.id }),
    ).toEqual({ ok: true, deleted: true });

    const after = t.call({ action: 'getCommunitiesState', idToken: TOKENS.a });
    expect(after.state.communities.map((c: { id: string }) => c.id)).toEqual([otherCom.community.id]);
    expect(after.state.events.map((e: { id: string }) => e.id)).toEqual([keepEvt.event.id]);
  });

  test('setCommunityOperator allows owner to promote/demote and gates createCommunityEvent (#177)', () => {
    const t = setup();
    t.call({ action: 'getCommunitiesState', idToken: TOKENS.a });
    t.call({ action: 'getCommunitiesState', idToken: TOKENS.b });
    const aId = String(t.userIdOf('member-a@example.com'));
    const bId = String(t.userIdOf('member-b@example.com'));

    const com = t.call({ action: 'createCommunity', idToken: TOKENS.a, name: 'Operators Club' });
    expect(com.ok).toBe(true);
    expect(com.community.adminIds).toEqual([]);

    // Non-member cannot be promoted
    expect(
      t.call({ action: 'setCommunityOperator', idToken: TOKENS.a, communityId: com.community.id, memberId: bId, isOperator: true }),
    ).toEqual({ ok: false, error: 'bad_request' });

    const joinRes = t.call({ action: 'joinCommunity', idToken: TOKENS.b, communityId: com.community.id });
    expect(joinRes.ok).toBe(true);

    // Regular member cannot create event
    expect(
      t.call({
        action: 'createCommunityEvent',
        idToken: TOKENS.b,
        communityId: com.community.id,
        title: 'Blocked Event',
        date: '2026-12-29',
        time: '10:00',
        visibility: 'public',
      }),
    ).toEqual({ ok: false, error: 'forbidden' });

    // Non-owner cannot promote operator
    expect(
      t.call({ action: 'setCommunityOperator', idToken: TOKENS.b, communityId: com.community.id, memberId: bId, isOperator: true }),
    ).toEqual({ ok: false, error: 'forbidden' });

    // Owner promotes Member B by display name
    const promoteRes = t.call({
      action: 'setCommunityOperator',
      idToken: TOKENS.a,
      communityId: com.community.id,
      memberId: 'Member B',
      isOperator: true,
    });
    expect(promoteRes.ok).toBe(true);
    expect(promoteRes.community.adminIds).toEqual([bId]);

    // Promoted operator can create event
    const opEvt = t.call({
      action: 'createCommunityEvent',
      idToken: TOKENS.b,
      communityId: com.community.id,
      title: 'Operator Event',
      date: '2026-12-30',
      time: '11:00',
      visibility: 'public',
    });
    expect(opEvt.ok).toBe(true);

    // getCommunitiesState returns memberDisplayMap and adminIds
    const state = t.call({ action: 'getCommunitiesState', idToken: TOKENS.a });
    expect(state.memberDisplayMap).toEqual({ [aId]: 'Member A', [bId]: 'Member B' });
    expect(state.state.communities[0].adminIds).toEqual([bId]);

    // Owner demotes Member B
    const demoteRes = t.call({
      action: 'setCommunityOperator',
      idToken: TOKENS.a,
      communityId: com.community.id,
      memberId: bId,
      isOperator: false,
    });
    expect(demoteRes.ok).toBe(true);
    expect(demoteRes.community.adminIds).toEqual([]);

    // Demoted member can no longer create events
    expect(
      t.call({
        action: 'createCommunityEvent',
        idToken: TOKENS.b,
        communityId: com.community.id,
        title: 'Blocked Again',
        date: '2026-12-31',
        time: '12:00',
        visibility: 'public',
      }),
    ).toEqual({ ok: false, error: 'forbidden' });
  });
});
describe('exercises catalog cache', () => {
  test('repeated exercises calls hit deps.cache without re-reading the exercises sheet', () => {
    const t = setup();
    let exerciseReads = 0;
    const db = {
      ...t.db,
      readRows: (tab: string) => {
        if (tab === 'exercises') exerciseReads += 1;
        return t.db.readRows(tab);
      },
    };

    const first = t.call({ action: 'exercises', idToken: TOKENS.a }, { db });
    expect(first.ok).toBe(true);
    expect(first.exercises).toHaveLength(2);
    expect(exerciseReads).toBe(1);
    expect(t.cache.entries.has('catalog:v1')).toBe(true);

    const second = t.call({ action: 'exercises', idToken: TOKENS.a }, { db });
    expect(second).toEqual(first);
    expect(exerciseReads).toBe(1);
  });

  test('addExercise invalidates the cached catalog so the next exercises call sees the new exercise', () => {
    const t = setup();
    const first = t.call({ action: 'exercises', idToken: TOKENS.a });
    expect(first.exercises).toHaveLength(2);
    expect(t.cache.entries.has('catalog:v1')).toBe(true);

    const added = t.call({
      action: 'addExercise',
      idToken: TOKENS.a,
      exercise: { id: ID.newEx, category: 'back', name: 'Barbell row' },
    });
    expect(added.ok).toBe(true);
    expect(t.cache.entries.has('catalog:v1')).toBe(false);

    const next = t.call({ action: 'exercises', idToken: TOKENS.a });
    expect(next.exercises).toHaveLength(3);
    expect(next.exercises.some((e: { id: string; name: string }) => e.id === ID.newEx && e.name === 'Barbell row')).toBe(true);
  });

  test('corrupt or oversized cache entries never break exercises reads', () => {
    const t = setup();
    t.cache.put('catalog:v1', '{not-valid-json');
    const throwingCache = {
      ...t.cache,
      put: (key: string, value: string) => {
        if (key === 'catalog:v1') throw new Error('Value too large');
        t.cache.put(key, value);
      },
    };

    const res = t.call({ action: 'exercises', idToken: TOKENS.a }, { cache: throwingCache });
    expect(res.ok).toBe(true);
    expect(res.exercises).toHaveLength(2);
  });
});

describe('MCP personal access tokens (rpmcp_)', () => {
  test('createMcpToken stores sha256 hash only, returns plaintext once, and listMcpTokens omits hash', () => {
    const t = setup();
    const created = t.call({ action: 'createMcpToken', idToken: TOKENS.a, label: '  Claude Desktop  ', scopes: 'read' });
    expect(created.ok).toBe(true);
    expect(created.token).toMatch(/^rpmcp_[0-9a-f]+$/);
    expect(created.record).toMatchObject({
      label: 'Claude Desktop',
      scopes: 'read',
      created_at: new Date(NOW).toISOString(),
      expires_at: new Date(NOW + 90 * 24 * 60 * 60 * 1000).toISOString(),
    });

    const rows = t.db.readRows('mcp_tokens');
    expect(rows).toHaveLength(1);
    expect(rows[0][3]).toBe(fakeSha256Hex(created.token));
    expect(JSON.stringify(rows)).not.toContain(created.token);

    const listed = t.call({ action: 'listMcpTokens', idToken: TOKENS.a });
    expect(listed.ok).toBe(true);
    expect(listed.tokens).toHaveLength(1);
    expect(listed.tokens[0]).toMatchObject({
      id: created.record.id,
      label: 'Claude Desktop',
      scopes: 'read',
      last_used_at: null,
    });
    expect('token_hash' in listed.tokens[0]).toBe(false);

    // Another member cannot see Member A's tokens.
    const listedB = t.call({ action: 'listMcpTokens', idToken: TOKENS.b });
    expect(listedB).toEqual({ ok: true, tokens: [] });
  });

  test('createMcpToken validates label, scope, and 10 active token limit', () => {
    const t = setup();
    expect(t.call({ action: 'createMcpToken', idToken: TOKENS.a, label: '   ', scopes: 'read' })).toEqual({ ok: false, error: 'bad_request' });
    expect(t.call({ action: 'createMcpToken', idToken: TOKENS.a, label: 'a'.repeat(41), scopes: 'read' })).toEqual({ ok: false, error: 'bad_request' });
    expect(t.call({ action: 'createMcpToken', idToken: TOKENS.a, label: 'Cursor', scopes: 'admin' })).toEqual({ ok: false, error: 'bad_request' });

    const createdIds: string[] = [];
    for (let i = 0; i < 10; i++) {
      const res = t.call({ action: 'createMcpToken', idToken: TOKENS.a, label: `Token ${i + 1}`, scopes: 'read' });
      expect(res.ok).toBe(true);
      createdIds.push(res.record.id);
    }
    expect(t.call({ action: 'createMcpToken', idToken: TOKENS.a, label: 'Token 11', scopes: 'read' })).toEqual({
      ok: false,
      error: 'bad_request',
    });

    // Revoking one frees a slot.
    expect(t.call({ action: 'revokeMcpToken', idToken: TOKENS.a, tokenId: createdIds[0] })).toEqual({
      ok: true,
      revoked: true,
      id: createdIds[0],
    });
    expect(t.call({ action: 'createMcpToken', idToken: TOKENS.a, label: 'Token 11', scopes: 'read' }).ok).toBe(true);
  });

  test('read vs read_write scope enforcement and management action block', () => {
    const t = setup();
    const readRes = t.call({ action: 'createMcpToken', idToken: TOKENS.a, label: 'Read', scopes: 'read' });
    const rwRes = t.call({ action: 'createMcpToken', idToken: TOKENS.a, label: 'ReadWrite', scopes: 'read_write' });
    const readToken = readRes.token as string;
    const rwToken = rwRes.token as string;

    // Read token can call read actions and updates last_used_at, without issuing rp1. sessionToken.
    const who = t.call({ action: 'whoami', idToken: readToken });
    expect(who).toEqual({ ok: true, displayName: 'Member A' });
    expect(t.call({ action: 'exercises', idToken: readToken }).ok).toBe(true);
    expect(t.call({ action: 'history', idToken: readToken }).ok).toBe(true);
    expect(t.call({ action: 'feed', idToken: readToken }).ok).toBe(true);
    expect(t.call({ action: 'getPet', idToken: readToken }).ok).toBe(true);
    expect(t.call({ action: 'listNotifications', idToken: readToken }).ok).toBe(true);
    expect(t.call({ action: 'getNotificationPrefs', idToken: readToken }).ok).toBe(true);

    const listedAfterUse = t.call({ action: 'listMcpTokens', idToken: TOKENS.a });
    expect(listedAfterUse.tokens[0].last_used_at).toBe(new Date(NOW).toISOString());

    // Read token cannot call write actions.
    expect(t.call({ action: 'savePet', idToken: readToken, species: 'shiba', name: 'Mochi' })).toEqual({
      ok: false,
      error: 'forbidden',
    });
    expect(
      t.call({
        action: 'addExercise',
        idToken: readToken,
        exercise: { id: ID.newEx, category: 'back', name: 'Barbell row' },
      }),
    ).toEqual({ ok: false, error: 'forbidden' });

    // Read-write token can call write actions.
    expect(t.call({ action: 'savePet', idToken: rwToken, species: 'shiba', name: 'Mochi' })).toEqual({
      ok: true,
      pet: { species: 'shiba', name: 'Mochi' },
    });

    // Neither read nor read_write rpmcp_ token can manage MCP tokens.
    for (const token of [readToken, rwToken]) {
      expect(t.call({ action: 'createMcpToken', idToken: token, label: 'Escalated', scopes: 'read_write' })).toEqual({
        ok: false,
        error: 'forbidden',
      });
      expect(t.call({ action: 'listMcpTokens', idToken: token })).toEqual({ ok: false, error: 'forbidden' });
      expect(t.call({ action: 'revokeMcpToken', idToken: token, tokenId: readRes.record.id })).toEqual({
        ok: false,
        error: 'forbidden',
      });
    }
  });

  test('revokeMcpToken checks UUID and ownership, and revoked/expired tokens are unauthenticated', () => {
    const t = setup();
    const created = t.call({ action: 'createMcpToken', idToken: TOKENS.a, label: 'Cursor', scopes: 'read' });
    const token = created.token as string;
    const tokenId = created.record.id as string;

    expect(t.call({ action: 'revokeMcpToken', idToken: TOKENS.a, tokenId: 'not-a-uuid' })).toEqual({
      ok: false,
      error: 'bad_request',
    });
    expect(t.call({ action: 'revokeMcpToken', idToken: TOKENS.b, tokenId })).toEqual({
      ok: false,
      error: 'forbidden',
    });
    expect(t.call({ action: 'revokeMcpToken', idToken: TOKENS.a, tokenId: uuid(9999) })).toEqual({
      ok: false,
      error: 'not_found',
    });

    // Expired token is rejected.
    const expiredCall = t.call({ action: 'whoami', idToken: token }, { nowMs: () => NOW + 90 * 24 * 60 * 60 * 1000 });
    expect(expiredCall).toEqual({ ok: false, error: 'unauthenticated' });

    // Revoked token is rejected and omitted from listMcpTokens.
    expect(t.call({ action: 'revokeMcpToken', idToken: TOKENS.a, tokenId })).toEqual({
      ok: true,
      revoked: true,
      id: tokenId,
    });
    expect(t.call({ action: 'whoami', idToken: token })).toEqual({ ok: false, error: 'unauthenticated' });
    expect(t.call({ action: 'listMcpTokens', idToken: TOKENS.a })).toEqual({ ok: true, tokens: [] });
  });
});
describe('web push subscriptions', () => {
  test('getPushSubscriptionStatus defaults to unsubscribed without creating the tab', () => {
    const t = setup();
    expect(t.call({ action: 'getPushSubscriptionStatus', idToken: TOKENS.a })).toEqual({
      ok: true,
      subscribed: false,
      count: 0,
      endpoints: [],
    });
    expect(t.db.tabs['push_subscriptions']).toBeUndefined();
  });

  test('savePushSubscription validates endpoint and keys', () => {
    const t = setup();
    expect(t.call({
      action: 'savePushSubscription',
      idToken: TOKENS.a,
      endpoint: 'http://insecure.example/push',
      p256dh: 'key-1',
      auth: 'auth-1',
    })).toEqual({ ok: false, error: 'bad_request' });
    expect(t.call({
      action: 'savePushSubscription',
      idToken: TOKENS.a,
      endpoint: 'https://push.example/sub/1',
      p256dh: '',
      auth: 'auth-1',
    })).toEqual({ ok: false, error: 'bad_request' });
    expect(t.call({
      action: 'savePushSubscription',
      idToken: TOKENS.a,
      endpoint: 'https://push.example/sub/1',
      p256dh: 'key-1',
      auth: '   ',
    })).toEqual({ ok: false, error: 'bad_request' });
  });

  test('savePushSubscription upserts idempotently, keeps PII out, and isolates per user', () => {
    const t = setup();
    const endpointA = 'https://push.example/sub/a1';
    expect(t.call({
      action: 'savePushSubscription',
      idToken: TOKENS.a,
      endpoint: endpointA,
      p256dh: 'p256dh-v1',
      auth: 'auth-v1',
      user_agent: 'TestBrowser/1.0',
    })).toEqual({ ok: true, subscribed: true, count: 1 });

    // Upsert same endpoint updates keys without duplicating
    expect(t.call({
      action: 'savePushSubscription',
      idToken: TOKENS.a,
      endpoint: endpointA,
      p256dh: 'p256dh-v2',
      auth: 'auth-v2',
      user_agent: 'TestBrowser/2.0',
    })).toEqual({ ok: true, subscribed: true, count: 1 });

    const rows = t.db.readRows('push_subscriptions');
    expect(rows.length).toBe(1);
    expect(rows[0][2]).toBe('p256dh-v2');
    expect(JSON.stringify(rows)).not.toContain('member-a@example.com');
    expect(JSON.stringify(rows)).not.toContain('sub-a');

    // User B isolation
    expect(t.call({ action: 'getPushSubscriptionStatus', idToken: TOKENS.b })).toEqual({
      ok: true,
      subscribed: false,
      count: 0,
      endpoints: [],
    });
    expect(t.call({
      action: 'removePushSubscription',
      idToken: TOKENS.b,
      endpoint: endpointA,
    })).toEqual({ ok: true, removed: 0, subscribed: false, count: 0 });

    // User A still subscribed, then removes own subscription
    expect(t.call({ action: 'getPushSubscriptionStatus', idToken: TOKENS.a })).toEqual({
      ok: true,
      subscribed: true,
      count: 1,
      endpoints: [endpointA],
    });
    expect(t.call({
      action: 'removePushSubscription',
      idToken: TOKENS.a,
      endpoint: endpointA,
    })).toEqual({ ok: true, removed: 1, subscribed: false, count: 0 });
  });

  test('saves, dispatches, and removes ExponentPushToken[...] subscriptions (#190)', () => {
    const t = setup();
    const expoToken = 'ExponentPushToken[native-device-123]';
    const saveRes = t.call({
      action: 'savePushSubscription',
      idToken: TOKENS.b,
      endpoint: expoToken,
      p256dh: 'expo',
      auth: 'expo',
      user_agent: 'native-ios',
    });
    expect(saveRes).toEqual({ ok: true, subscribed: true, count: 1 });

    // Rejects malformed Expo tokens
    expect(
      t.call({
        action: 'savePushSubscription',
        idToken: TOKENS.b,
        endpoint: 'ExponentPushToken[bad token',
        p256dh: 'expo',
        auth: 'expo',
      }),
    ).toEqual({ ok: false, error: 'bad_request' });

    const calls: Array<{ url: string; body: any }> = [];
    const fetchPush = (url: string, _secret: string, body: any) => {
      calls.push({ url, body });
      return { status: 200, body: JSON.stringify({ ok: true, sent: 1, goneEndpoints: [] }) };
    };
    const saveWorkoutRes = t.call(
      { action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) },
      { pushWorkerUrl: 'https://push.example', pushDispatchSecret: 'sec', fetchPush },
    );
    expect(saveWorkoutRes).toEqual({ ok: true, saved: true });
    expect(calls).toHaveLength(1);
    expect(calls[0].body.subscriptions).toEqual([{ endpoint: expoToken, p256dh: 'expo', auth: 'expo' }]);

    expect(
      t.call({
        action: 'removePushSubscription',
        idToken: TOKENS.b,
        endpoint: expoToken,
      }),
    ).toEqual({ ok: true, removed: 1, subscribed: false, count: 0 });
  });
});

describe('web push dispatch', () => {
  test('no-ops when pushWorkerUrl or pushDispatchSecret are missing', () => {
    const t = setup();
    let called = 0;
    const fetchPush = () => {
      called += 1;
      return { status: 200, body: JSON.stringify({ sent: 1, goneEndpoints: [] }) };
    };
    t.call({
      action: 'savePushSubscription',
      idToken: TOKENS.b,
      endpoint: 'https://push.example/sub/b1',
      p256dh: 'p256dh-b1',
      auth: 'auth-b1',
    });
    const res = t.call(
      { action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) },
      { fetchPush },
    );
    expect(res).toEqual({ ok: true, saved: true });
    expect(called).toBe(0);
  });

  test('dispatches with Bearer auth and PII-free payload, and prunes 410 goneEndpoints', () => {
    const t = setup();
    const endpointB = 'https://push.example/sub/b1';
    t.call({
      action: 'savePushSubscription',
      idToken: TOKENS.b,
      endpoint: endpointB,
      p256dh: 'p256dh-b1',
      auth: 'auth-b1',
    });
    const calls: Array<{ url: string; secret: string; body: unknown }> = [];
    const fetchPush = (url: string, secret: string, body: unknown) => {
      calls.push({ url, secret, body });
      return { status: 200, body: JSON.stringify({ sent: 0, gone: 1, goneEndpoints: [endpointB] }) };
    };
    const res = t.call(
      { action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) },
      {
        pushWorkerUrl: 'https://worker.example/',
        pushDispatchSecret: 'test-dispatch-secret',
        fetchPush,
      },
    );
    expect(res).toEqual({ ok: true, saved: true });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://worker.example/push');
    expect(calls[0].secret).toBe('test-dispatch-secret');
    const serialized = JSON.stringify(calls[0].body);
    expect(serialized).not.toContain('member-a@example.com');
    expect(serialized).not.toContain('member-b@example.com');
    expect(serialized).not.toContain('sub-');
    expect(serialized).not.toContain('user_id');
    expect(t.db.readRows('push_subscriptions')).toHaveLength(0);
  });

  test('respects notification prefs (kudos: false does not dispatch)', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });
    t.call({
      action: 'savePushSubscription',
      idToken: TOKENS.a,
      endpoint: 'https://push.example/sub/a1',
      p256dh: 'p256dh-a1',
      auth: 'auth-a1',
    });
    t.call({
      action: 'updateNotificationPrefs',
      idToken: TOKENS.a,
      enabled: true,
      friend_activity: true,
      kudos: false,
      comments: true,
    });
    let called = 0;
    const fetchPush = () => {
      called += 1;
      return { status: 200, body: JSON.stringify({ sent: 1, goneEndpoints: [] }) };
    };
    const res = t.call(
      { action: 'toggleReaction', idToken: TOKENS.b, workoutId: ID.a1, emoji: '🔥' },
      {
        pushWorkerUrl: 'https://worker.example',
        pushDispatchSecret: 'test-dispatch-secret',
        fetchPush,
      },
    );
    expect(res).toEqual({ ok: true, active: true, emoji: '🔥' });
    expect(called).toBe(0);
  });

  test('swallows fetchPush errors so kudos and saveWorkout still succeed', () => {
    const t = setup();
    t.call({
      action: 'savePushSubscription',
      idToken: TOKENS.a,
      endpoint: 'https://push.example/sub/a1',
      p256dh: 'p256dh-a1',
      auth: 'auth-a1',
    });
    t.call({
      action: 'savePushSubscription',
      idToken: TOKENS.b,
      endpoint: 'https://push.example/sub/b1',
      p256dh: 'p256dh-b1',
      auth: 'auth-b1',
    });
    const throwingFetchPush = () => {
      throw new Error('network down');
    };
    const saveRes = t.call(
      { action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) },
      {
        pushWorkerUrl: 'https://worker.example',
        pushDispatchSecret: 'test-dispatch-secret',
        fetchPush: throwingFetchPush,
      },
    );
    expect(saveRes).toEqual({ ok: true, saved: true });
    const kudosRes = t.call(
      { action: 'toggleReaction', idToken: TOKENS.b, workoutId: ID.a1, emoji: '👏' },
      {
        pushWorkerUrl: 'https://worker.example',
        pushDispatchSecret: 'test-dispatch-secret',
        fetchPush: throwingFetchPush,
      },
    );
    expect(kudosRes).toEqual({ ok: true, active: true, emoji: '👏' });
  });
});

describe('follow notifications', () => {
  test('following sends in-app notification and Web Push; unfollowing sends neither', () => {
    const t = setup();
    const endpointB = 'https://push.example/sub/b1';
    t.call({
      action: 'savePushSubscription',
      idToken: TOKENS.b,
      endpoint: endpointB,
      p256dh: 'p256dh-b1',
      auth: 'auth-b1',
    });
    const bId = String(t.userIdOf('member-b@example.com'));
    const calls: Array<{ url: string; secret: string; body: { subscriptions: unknown[]; payload: Record<string, unknown> } }> = [];
    const fetchPush = (url: string, secret: string, body: { subscriptions: unknown[]; payload: Record<string, unknown> }) => {
      calls.push({ url, secret, body });
      return { status: 200, body: JSON.stringify({ sent: 1, goneEndpoints: [] }) };
    };
    const pushOpts = {
      pushWorkerUrl: 'https://worker.example',
      pushDispatchSecret: 'test-dispatch-secret',
      fetchPush,
    };

    const followRes = t.call({ action: 'toggleFollow', idToken: TOKENS.a, targetUserId: bId }, pushOpts);
    expect(followRes.ok).toBe(true);
    expect(followRes.following).toBe(true);

    const bList = t.call({ action: 'listNotifications', idToken: TOKENS.b });
    expect(bList.notifications).toHaveLength(1);
    expect(bList.notifications[0].type).toBe('friend_activity');
    expect(bList.notifications[0].workout_id).toBe('');
    expect(bList.notifications[0].message).toBe('Member A started following you');

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://worker.example/push');
    expect(calls[0].secret).toBe('test-dispatch-secret');
    expect(calls[0].body.payload).toEqual({
      title: 'Roku Pack',
      body: 'Member A started following you',
      url: '/activity',
      type: 'friend_activity',
    });
    const serialized = JSON.stringify(calls[0].body);
    expect(serialized).not.toContain('member-a@example.com');
    expect(serialized).not.toContain('member-b@example.com');
    expect(serialized).not.toContain('sub-');
    expect(serialized).not.toContain('user_id');

    const unfollowRes = t.call({ action: 'toggleFollow', idToken: TOKENS.a, targetUserId: bId }, pushOpts);
    expect(unfollowRes.ok).toBe(true);
    expect(unfollowRes.following).toBe(false);
    expect(t.call({ action: 'listNotifications', idToken: TOKENS.b }).notifications).toHaveLength(1);
    expect(calls).toHaveLength(1);
  });

  test('respects target friend_activity: false and enabled: false prefs', () => {
    const t = setup();
    t.call({
      action: 'savePushSubscription',
      idToken: TOKENS.b,
      endpoint: 'https://push.example/sub/b1',
      p256dh: 'p256dh-b1',
      auth: 'auth-b1',
    });
    const bId = String(t.userIdOf('member-b@example.com'));
    let called = 0;
    const fetchPush = () => {
      called += 1;
      return { status: 200, body: JSON.stringify({ sent: 1, goneEndpoints: [] }) };
    };
    const pushOpts = {
      pushWorkerUrl: 'https://worker.example',
      pushDispatchSecret: 'test-dispatch-secret',
      fetchPush,
    };

    t.call({
      action: 'updateNotificationPrefs',
      idToken: TOKENS.b,
      enabled: true,
      friend_activity: false,
      kudos: true,
      comments: true,
    });
    expect(t.call({ action: 'toggleFollow', idToken: TOKENS.a, targetUserId: bId }, pushOpts).following).toBe(true);
    expect(t.call({ action: 'listNotifications', idToken: TOKENS.b }).notifications).toHaveLength(0);
    expect(called).toBe(0);

    // Unfollow then re-follow with master enabled: false
    t.call({ action: 'toggleFollow', idToken: TOKENS.a, targetUserId: bId }, pushOpts);
    t.call({
      action: 'updateNotificationPrefs',
      idToken: TOKENS.b,
      enabled: false,
      friend_activity: true,
      kudos: true,
      comments: true,
    });
    expect(t.call({ action: 'toggleFollow', idToken: TOKENS.a, targetUserId: bId }, pushOpts).following).toBe(true);
    expect(t.call({ action: 'listNotifications', idToken: TOKENS.b }).notifications).toHaveLength(0);
    expect(called).toBe(0);
  });

  test('swallows fetchPush errors so toggleFollow still succeeds', () => {
    const t = setup();
    t.call({
      action: 'savePushSubscription',
      idToken: TOKENS.b,
      endpoint: 'https://push.example/sub/b1',
      p256dh: 'p256dh-b1',
      auth: 'auth-b1',
    });
    const bId = String(t.userIdOf('member-b@example.com'));
    const res = t.call(
      { action: 'toggleFollow', idToken: TOKENS.a, targetUserId: bId },
      {
        pushWorkerUrl: 'https://worker.example',
        pushDispatchSecret: 'test-dispatch-secret',
        fetchPush: () => {
          throw new Error('network down');
        },
      },
    );
    expect(res.ok).toBe(true);
    expect(res.following).toBe(true);
    expect(t.call({ action: 'listNotifications', idToken: TOKENS.b }).notifications).toHaveLength(1);
  });
});

describe('feed memberProfiles (#96)', () => {
  test('returns ONLY friend-visible region, ageBracket, and weightKg with no private fields or PII', () => {
    const t = setup();
    t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) });
    t.call({
      action: 'updateMyProfile',
      idToken: TOKENS.a,
      profile: {
        weightKg: 70,
        heightCm: 175,
        ageBracket: '30-39',
        region: 'Tokyo',
        bio: 'Secret bio',
        hobbies: 'Secret hobby',
        visibility: {
          weightKg: 'friends',
          heightCm: 'friends',
          ageBracket: 'private',
          region: 'friends',
          bio: 'friends',
          hobbies: 'friends',
        },
      },
    });
    t.call({
      action: 'updateMyProfile',
      idToken: TOKENS.b,
      profile: {
        weightKg: 80,
        region: 'Osaka',
        ageBracket: '20-29',
        visibility: {
          weightKg: 'private',
          region: 'private',
          ageBracket: 'private',
        },
      },
    });

    const feed = t.call({ action: 'feed', idToken: TOKENS.b });
    expect(feed.ok).toBe(true);
    expect(feed.memberProfiles).toEqual({
      'Member A': { weightKg: 70, region: 'Tokyo' },
    });
    const serialized = JSON.stringify(feed.memberProfiles);
    expect(serialized).not.toContain('30-39');
    expect(serialized).not.toContain('175');
    expect(serialized).not.toContain('Secret bio');
    expect(serialized).not.toContain('Secret hobby');
    expect(serialized).not.toContain('Osaka');
    expect(serialized).not.toContain('@example.com');
    expect(serialized).not.toContain('google_sub');
  });
});

describe('training_plans', () => {
  test('CRUD, name-based catalog matching, ownership isolation, and updated_at desc sort', () => {
    const t = setup();
    expect(t.call({ action: 'listTrainingPlans', idToken: TOKENS.a })).toEqual({ ok: true, plans: [] });
    expect(t.db.tabs.training_plans).toEqual([backend.TABS.training_plans]);

    // Unknown exercise rejected cleanly.
    expect(
      t.call({
        action: 'createTrainingPlan',
        idToken: TOKENS.a,
        title: 'Push Day',
        exercises: [{ exercise: 'Nonexistent Lift', target_sets: 3, target_reps: 10 }],
      }),
    ).toEqual({ ok: false, error: 'bad_request' });

    // Create by case-insensitive exercise name & by exercise_id.
    const created1 = t.call({
      action: 'createTrainingPlan',
      idToken: TOKENS.a,
      title: 'Push Day',
      notes: 'Focus on pause reps',
      exercises: [
        { exercise: '  bench PRESS  ', target_sets: 4, target_reps: 8, target_weight_kg: 72.5, notes: 'Controlled eccentric' },
        { exercise_id: ID.squat, target_sets: 3, target_reps: 5, target_weight_kg: 100 },
      ],
    });
    expect(created1.ok).toBe(true);
    expect(created1.plan.source).toBe('manual');
    expect(created1.plan.exercises).toEqual([
      {
        exercise_id: ID.bench,
        exercise: 'Bench press',
        exercise_ja: 'ベンチプレス',
        category: 'chest',
        target_sets: 4,
        target_reps: 8,
        target_weight_kg: 72.5,
        notes: 'Controlled eccentric',
      },
      {
        exercise_id: ID.squat,
        exercise: 'Squat',
        exercise_ja: 'スクワット',
        category: 'legs',
        target_sets: 3,
        target_reps: 5,
        target_weight_kg: 100,
        notes: '',
      },
    ]);

    const created2 = t.call({
      action: 'createTrainingPlan',
      idToken: TOKENS.a,
      title: 'Leg Day',
      source: 'ai',
      exercises: [{ exercise_id: ID.squat, target_sets: 5, target_reps: 5, target_weight_kg: 110 }],
    });
    expect(created2.ok).toBe(true);
    expect(created2.plan.source).toBe('ai');

    // Ownership isolation: user B cannot list, update, or delete user A's plans.
    expect(t.call({ action: 'listTrainingPlans', idToken: TOKENS.b })).toEqual({ ok: true, plans: [] });
    expect(
      t.call({ action: 'updateTrainingPlan', idToken: TOKENS.b, planId: created1.plan.id, title: 'Hijack' }),
    ).toEqual({ ok: false, error: 'not_found' });
    expect(t.call({ action: 'deleteTrainingPlan', idToken: TOKENS.b, planId: created1.plan.id })).toEqual({
      ok: false,
      error: 'not_found',
    });

    // Update title & notes.
    const updated = t.call({
      action: 'updateTrainingPlan',
      idToken: TOKENS.a,
      planId: created1.plan.id,
      title: 'Push Day v2',
      notes: 'Add drop set',
    });
    expect(updated.ok).toBe(true);
    expect(updated.plan.title).toBe('Push Day v2');
    expect(updated.plan.notes).toBe('Add drop set');
    expect(updated.plan.exercises).toHaveLength(2);

    // Delete plan 2.
    expect(t.call({ action: 'deleteTrainingPlan', idToken: TOKENS.a, planId: created2.plan.id })).toEqual({
      ok: true,
      deleted: true,
    });
    const listAfter = t.call({ action: 'listTrainingPlans', idToken: TOKENS.a });
    expect(listAfter.ok).toBe(true);
    expect(listAfter.plans).toHaveLength(1);
    expect(listAfter.plans[0].title).toBe('Push Day v2');
  });

  test('enforces 20-plan cap per user', () => {
    const t = setup();
    for (let i = 0; i < 20; i++) {
      const res = t.call({
        action: 'createTrainingPlan',
        idToken: TOKENS.a,
        title: `Plan ${i + 1}`,
        exercises: [{ exercise_id: ID.bench, target_sets: 3, target_reps: 10 }],
      });
      expect(res.ok).toBe(true);
    }
    expect(
      t.call({
        action: 'createTrainingPlan',
        idToken: TOKENS.a,
        title: 'Plan 21',
        exercises: [{ exercise_id: ID.bench, target_sets: 3, target_reps: 10 }],
      }),
    ).toEqual({ ok: false, error: 'bad_request' });

    // User B still has full quota.
    expect(
      t.call({
        action: 'createTrainingPlan',
        idToken: TOKENS.b,
        title: 'B Plan 1',
        exercises: [{ exercise_id: ID.squat, target_sets: 3, target_reps: 5 }],
      }).ok,
    ).toBe(true);
  });

  test('enforces MCP read vs read_write scope and defaults source to ai', () => {
    const t = setup();
    const readTok = t.call({ action: 'createMcpToken', idToken: TOKENS.a, label: 'ReadOnly', scopes: 'read' }).token;
    const rwTok = t.call({ action: 'createMcpToken', idToken: TOKENS.a, label: 'ReadWrite', scopes: 'read_write' }).token;

    expect(t.call({ action: 'listTrainingPlans', idToken: readTok })).toEqual({ ok: true, plans: [] });
    expect(
      t.call({
        action: 'createTrainingPlan',
        idToken: readTok,
        title: 'AI Plan',
        exercises: [{ exercise: 'Bench press', target_sets: 3, target_reps: 8 }],
      }),
    ).toEqual({ ok: false, error: 'forbidden' });

    const created = t.call({
      action: 'createTrainingPlan',
      idToken: rwTok,
      title: 'AI Push',
      exercises: [{ exercise: 'Bench press', target_sets: 3, target_reps: 8, target_weight_kg: 65 }],
    });
    expect(created.ok).toBe(true);
    expect(created.plan.source).toBe('ai');

    expect(
      t.call({ action: 'updateTrainingPlan', idToken: readTok, planId: created.plan.id, title: 'Blocked' }),
    ).toEqual({ ok: false, error: 'forbidden' });
    expect(t.call({ action: 'deleteTrainingPlan', idToken: readTok, planId: created.plan.id })).toEqual({
      ok: false,
      error: 'forbidden',
    });

    expect(t.call({ action: 'deleteTrainingPlan', idToken: rwTok, planId: created.plan.id })).toEqual({
      ok: true,
      deleted: true,
    });
  });
});

describe('partner progress & skins (#138)', () => {
  test('saveWorkout increments active partner XP independently per species', () => {
    const t = setup();
    expect(t.call({ action: 'savePet', idToken: TOKENS.a, species: 'shiba', name: 'Roku' }).ok).toBe(true);
    // 3 sets -> 50 + 15 = 65 XP
    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) }).ok).toBe(true);

    // Switch active partner to bear
    expect(t.call({ action: 'savePet', idToken: TOKENS.a, species: 'bear', name: 'Kuma' }).ok).toBe(true);
    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a2) }).ok).toBe(true);

    const res = t.call({ action: 'getPartnerProgress', idToken: TOKENS.a });
    expect(res).toEqual({
      ok: true,
      progress: {
        shiba: { species: 'shiba', xp: 65, active_skin: 'classic' },
        bear: { species: 'bear', xp: 65, active_skin: 'classic' },
      }, userLevel: 2, userXp: 130,
    });
  });

  test('getPartnerProgress seeds historical XP for existing user with no partner_progress rows', () => {
    const t = setup();
    // Save workout before selecting pet so partner_progress is empty
    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) }).ok).toBe(true);
    expect(t.call({ action: 'savePet', idToken: TOKENS.a, species: 'cat', name: 'Mochi' }).ok).toBe(true);

    const res = t.call({ action: 'getPartnerProgress', idToken: TOKENS.a });
    expect(res).toEqual({
      ok: true,
      progress: {
        cat: { species: 'cat', xp: 65, active_skin: 'classic' },
      }, userLevel: 1, userXp: 65,
    });
  });

  test('setPartnerSkin enforces 150 XP threshold and persists equipped skin', () => {
    const t = setup();
    expect(t.call({ action: 'savePet', idToken: TOKENS.a, species: 'shiba', name: 'Roku' }).ok).toBe(true);
    // 1 workout (3 sets = 65 XP) -> suit locked
    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) }).ok).toBe(true);
    expect(t.call({ action: 'setPartnerSkin', idToken: TOKENS.a, species: 'shiba', skin: 'suit' })).toEqual({
      ok: false,
      error: 'forbidden',
    });

    // 2 more workouts -> 195 XP >= 150 XP -> suit unlocked
    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a2) }).ok).toBe(true);
    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(uuid(444)) }).ok).toBe(true);
    expect(t.call({ action: 'setPartnerSkin', idToken: TOKENS.a, species: 'shiba', skin: 'suit' })).toEqual({
      ok: true,
      species: 'shiba',
      xp: 195,
      active_skin: 'suit',
    });

    expect(t.call({ action: 'getPet', idToken: TOKENS.a })).toEqual({
      ok: true,
      pet: { species: 'shiba', name: 'Roku', skin: 'suit' },
    });
  });

  test('feed authorPet includes equipped skin', () => {
    const t = setup();
    expect(t.call({ action: 'savePet', idToken: TOKENS.a, species: 'bear', name: 'Kuma' }).ok).toBe(true);
    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a1) }).ok).toBe(true);
    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(ID.a2) }).ok).toBe(true);
    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(uuid(445)) }).ok).toBe(true);
    expect(t.call({ action: 'setPartnerSkin', idToken: TOKENS.a, species: 'bear', skin: 'suit' }).ok).toBe(true);

    const feed = t.call({ action: 'feed', idToken: TOKENS.b });
    expect(feed.items[0].authorPet).toMatchObject({
      species: 'bear',
      name: 'Kuma',
      skin: 'suit',
    });
  });

  test('savePet and getPartnerProgress accept unlockable species fox, otter, and owl', () => {
    const t = setup();
    for (const [species, name] of [
      ['fox', 'Kitsune'],
      ['otter', 'Kawa'],
      ['owl', 'Fuku'],
    ] as const) {
      expect(t.call({ action: 'savePet', idToken: TOKENS.a, species, name })).toEqual({
        ok: true,
        pet: { species, name },
      });
      expect(t.call({ action: 'getPet', idToken: TOKENS.a })).toEqual({
        ok: true,
        pet: { species, name, skin: 'classic' },
      });
    }
    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(uuid(446)) }).ok).toBe(true);
    const progressRes = t.call({ action: 'getPartnerProgress', idToken: TOKENS.a });
    expect(progressRes.ok).toBe(true);
    expect(progressRes.progress.owl).toEqual({ species: 'owl', xp: 65, active_skin: 'classic' });
  });
});

describe('structured validation errors (Issue #152)', () => {
  test('saveWorkout returns structured detail and issues for unknown exercise_id at sets[1]', () => {
    const t = setup();
    const unknownId = uuid(999);
    const res = t.call({
      action: 'saveWorkout',
      idToken: TOKENS.a,
      workout: workout(uuid(501), {
        sets: [
          { exercise_id: ID.bench, position: 1, reps: 10, weight_kg: 60 },
          { exercise_id: unknownId, position: 2, reps: 8, weight_kg: 40 },
        ],
      }),
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('bad_request');
    expect(res.detail).toContain('unknown exercise_id at sets[1]: ' + unknownId);
    expect(res.issues).toEqual([
      {
        field: 'sets[1].exercise_id',
        reason: 'unknown_exercise_id',
        detail: 'unknown exercise_id at sets[1]: ' + unknownId,
      },
    ]);
  });

  test('updateWorkoutSets returns structured detail and issues for unknown exercise_id', () => {
    const t = setup();
    const workoutId = uuid(502);
    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(workoutId) }).ok).toBe(true);
    const unknownId = uuid(998);
    const res = t.call({
      action: 'updateWorkoutSets',
      idToken: TOKENS.a,
      workoutId,
      sets: [{ exercise_id: unknownId, position: 1, reps: 5, weight_kg: 80 }],
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('bad_request');
    expect(res.detail).toContain('unknown exercise_id at sets[0]: ' + unknownId);
    expect(res.issues).toEqual([
      {
        field: 'sets[0].exercise_id',
        reason: 'unknown_exercise_id',
        detail: 'unknown exercise_id at sets[0]: ' + unknownId,
      },
    ]);
  });

  test('saveWorkout returns all invalid field issues together without leaking email, google_sub, or stack traces', () => {
    const t = setup();
    const res = t.call({
      action: 'saveWorkout',
      idToken: TOKENS.a,
      workout: workout(uuid(503), {
        date: '15-12-2026',
        sets: [{ exercise_id: ID.bench, position: 1, reps: 0, weight_kg: 99999 }],
      }),
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('bad_request');
    expect(res.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'workout.date', reason: 'invalid_date' }),
        expect.objectContaining({ field: 'sets[0].reps', reason: 'out_of_range' }),
        expect.objectContaining({ field: 'sets[0].weight_kg', reason: 'out_of_range' }),
      ]),
    );
    expect(res.detail).toContain('invalid date');
    expect(res.detail).toContain('reps out of range at sets[0]');
    expect(res.detail).toContain('weight_kg out of range at sets[0]');
    expect(res).not.toHaveProperty('stack');
    const serialized = JSON.stringify(res);
    expect(serialized).not.toContain('member-a@example.com');
    expect(serialized).not.toContain('google_sub');
    expect(serialized).not.toContain('sub-member-a@example.com');
    expect(serialized).not.toMatch(/\\n\s+at\s+/);
  });
});

describe('userLevel vs partner level separation', () => {
  test('feed returns distinct userLevel (total XP) and authorPet.level (per-partner XP) with zero PII leakage', () => {
    const t = setup();
    // Member A trains with shiba (high XP: 4 workouts * 65 XP = 260 XP)
    expect(t.call({ action: 'savePet', idToken: TOKENS.a, species: 'shiba', name: 'Roku' }).ok).toBe(true);
    for (let i = 0; i < 4; i++) {
      expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(uuid(600 + i)) }).ok).toBe(true);
    }
    // Switch to a newer partner (bear) and log 1 workout (65 XP)
    expect(t.call({ action: 'savePet', idToken: TOKENS.a, species: 'bear', name: 'Kuma' }).ok).toBe(true);
    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(uuid(610)) }).ok).toBe(true);

    // Total workout XP = 5 * 65 = 325 XP; bear partner XP = 65 XP
    const feedRes = t.call({ action: 'feed', idToken: TOKENS.b });
    expect(feedRes.ok).toBe(true);
    expect(feedRes.items.length).toBeGreaterThan(0);
    const item = feedRes.items[0];
    expect(item.userXp).toBe(325);
    expect(item.userLevel).toBeGreaterThan(item.authorPet.level);
    expect(item.authorPet.species).toBe('bear');

    const serialized = JSON.stringify(feedRes);
    expect(serialized).not.toContain('member-a@example.com');
    expect(serialized).not.toContain('google_sub');
    expect(serialized).not.toContain('sub-member-a@example.com');
  });

  test('getPartnerProgress returns progress, userXp, and userLevel matching total workout XP', () => {
    const t = setup();
    expect(t.call({ action: 'savePet', idToken: TOKENS.a, species: 'shiba', name: 'Roku' }).ok).toBe(true);
    for (let i = 0; i < 4; i++) {
      expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(uuid(620 + i)) }).ok).toBe(true);
    }
    expect(t.call({ action: 'savePet', idToken: TOKENS.a, species: 'bear', name: 'Kuma' }).ok).toBe(true);
    expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(uuid(630)) }).ok).toBe(true);

    const res = t.call({ action: 'getPartnerProgress', idToken: TOKENS.a });
    expect(res.ok).toBe(true);
    expect(res.progress.shiba.xp).toBe(260);
    expect(res.progress.bear.xp).toBe(65);
    expect(res.userXp).toBe(325);
    expect(res.userLevel).toBeGreaterThan(1);
  });
});
describe('updateMyProfile displayName', () => { test('valid displayName update persists and is reflected in getMemberProfile and feed', () => { const t = setup(); expect(t.call({ action: 'saveWorkout', idToken: TOKENS.a, workout: workout(uuid(700)) }).ok).toBe(true); const updated = t.call({ action: 'updateMyProfile', idToken: TOKENS.a, displayName: 'Roku Runner', profile: { bio: 'Lifting daily' } }); expect(updated.ok).toBe(true); expect(updated.displayName).toBe('Roku Runner'); const selfRes = t.call({ action: 'getMemberProfile', idToken: TOKENS.a }); expect(selfRes.ok).toBe(true); expect(selfRes.displayName).toBe('Roku Runner'); const aId = String(t.userIdOf('member-a@example.com')); const otherRes = t.call({ action: 'getMemberProfile', idToken: TOKENS.b, userId: aId }); expect(otherRes.ok).toBe(true); expect(otherRes.displayName).toBe('Roku Runner'); const feedRes = t.call({ action: 'feed', idToken: TOKENS.b }); expect(feedRes.ok).toBe(true); expect(feedRes.items.length).toBeGreaterThan(0); expect(feedRes.items[0].author).toBe('Roku Runner'); }); test('trims whitespace and strips control characters and newlines', () => { const t = setup(); const updated = t.call({ action: 'updateMyProfile', idToken: TOKENS.a, displayName: '  Roku\n\tRunner\u0007  ', profile: {} }); expect(updated.ok).toBe(true); expect(updated.displayName).toBe('Roku Runner'); expect(t.call({ action: 'getMemberProfile', idToken: TOKENS.a }).displayName).toBe('Roku Runner'); }); test('rejects empty and over-40-char displayName values with bad_request', () => { const t = setup(); expect(t.call({ action: 'updateMyProfile', idToken: TOKENS.a, displayName: '   \n\t  ', profile: {} })).toEqual({ ok: false, error: 'bad_request' }); expect(t.call({ action: 'updateMyProfile', idToken: TOKENS.a, displayName: 'A'.repeat(41), profile: {} })).toEqual({ ok: false, error: 'bad_request' }); expect(t.call({ action: 'getMemberProfile', idToken: TOKENS.a }).displayName).toBe('Member A'); }); test('isolates per-user updates and never leaks email or google_sub', () => { const t = setup(); const beforeB = t.call({ action: 'getMemberProfile', idToken: TOKENS.b }); expect(beforeB.displayName).toBe('Member B'); const updated = t.call({ action: 'updateMyProfile', idToken: TOKENS.a, displayName: 'Alpha Name', profile: { bio: 'Bio A' } }); expect(updated.ok).toBe(true); const afterB = t.call({ action: 'getMemberProfile', idToken: TOKENS.b }); expect(afterB.displayName).toBe('Member B'); const afterA = t.call({ action: 'getMemberProfile', idToken: TOKENS.a }); expect(afterA.displayName).toBe('Alpha Name'); const serialized = JSON.stringify({ updated, afterA, afterB }); expect(serialized).not.toContain('member-a@example.com'); expect(serialized).not.toContain('member-b@example.com'); expect(serialized).not.toContain('google_sub'); expect(serialized).not.toContain('sub-member-a@example.com'); }); });
