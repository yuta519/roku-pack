import { ApiError, AuthError, createApiClient, NotMemberError } from '@/infra/api-client';

function fakeFetch(reply: (body: any) => { status?: number; json?: unknown; text?: string } | Error) {
  const calls: { url: string; init: any; body: any }[] = [];
  const fetchFn = (async (url: string, init: any) => {
    const body = JSON.parse(init.body);
    calls.push({ url, init, body });
    const r = reply(body);
    if (r instanceof Error) throw r;
    const status = r.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => {
        if (r.text !== undefined) return JSON.parse(r.text);
        return r.json;
      },
    };
  }) as unknown as typeof fetch;
  return { fetchFn, calls };
}

const URL = 'https://script.google.com/macros/s/abc/exec';

test('posts text/plain JSON with the ID token, so the browser sends no preflight', async () => {
  const { fetchFn, calls } = fakeFetch(() => ({ json: { ok: true, displayName: 'Member A' } }));
  const api = createApiClient({ url: URL, getIdToken: () => 'id-token', fetchFn });

  expect(await api.whoami()).toEqual({ displayName: 'Member A' });
  expect(calls[0].url).toBe(URL);
  expect(calls[0].init).toMatchObject({ method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' } });
  expect(calls[0].body).toEqual({ action: 'whoami', idToken: 'id-token' });
});

const WORKOUT = {
  id: 'w1',
  date: '2026-12-15',
  started_at: '2026-12-15T13:00:00-05:00',
  finished_at: '2026-12-15T14:00:00-05:00',
  sets: [{ exercise_id: 'x1', position: 1, reps: 5, weight_kg: 100 }],
  voice_notes: [],
};
const ROW = { id: 'x1', category: 'back' as const, name: 'Row' };

test('each action sends what it needs and reads its answer', async () => {
  const replies: Record<string, unknown> = {
    exercises: { ok: true, exercises: [ROW] },
    addExercise: { ok: true, exercise: { ...ROW, id: 'canonical' } },
    saveWorkout: { ok: true, saved: true },
    convertVoiceNotes: { ok: true, converted: 2 },
    deleteWorkout: { ok: true, deleted: true },
    updateWorkoutSets: { ok: true, updated: true },
    history: { ok: true, workouts: [] },
    feed: { ok: true, items: [], nextCursor: null },
  };
  const { fetchFn, calls } = fakeFetch((body) => ({ json: replies[body.action] }));
  const api = createApiClient({ url: URL, getIdToken: () => 'id-token', fetchFn });

  expect(await api.exercises()).toEqual([ROW]);
  expect(await api.addExercise(ROW)).toEqual({ ...ROW, id: 'canonical' });
  await api.saveWorkout(WORKOUT);
  expect(await api.convertVoiceNotes('w1')).toEqual({ converted: 2 });
  await api.deleteWorkout('w1');
  await api.updateWorkoutSets('w1', WORKOUT.sets);
  expect(await api.history()).toEqual({ workouts: [] });
  expect(await api.feed('123|w1')).toEqual({ items: [], nextCursor: null });

  expect(calls.map((c) => c.body)).toEqual([
    { action: 'exercises', idToken: 'id-token' },
    { action: 'addExercise', idToken: 'id-token', exercise: ROW },
    { action: 'saveWorkout', idToken: 'id-token', workout: WORKOUT },
    { action: 'convertVoiceNotes', idToken: 'id-token', workoutId: 'w1' },
    { action: 'deleteWorkout', idToken: 'id-token', workoutId: 'w1' },
    { action: 'updateWorkoutSets', idToken: 'id-token', workoutId: 'w1', sets: WORKOUT.sets },
    { action: 'history', idToken: 'id-token' },
    { action: 'feed', idToken: 'id-token', cursor: '123|w1' },
  ]);
});

test('an addExercise answer without an exercise is a bad response', async () => {
  const api = createApiClient({ url: URL, getIdToken: () => 't', fetchFn: fakeFetch(() => ({ json: { ok: true } })).fetchFn });

  await expect(api.addExercise(ROW)).rejects.toMatchObject({ code: 'bad_response' });
});

test('no token: AuthError without calling the script', async () => {
  const { fetchFn, calls } = fakeFetch(() => ({ json: { ok: true } }));

  await expect(createApiClient({ url: URL, getIdToken: () => null, fetchFn }).whoami()).rejects.toBeInstanceOf(AuthError);
  expect(calls).toEqual([]);
});

test('error codes map to error types by code, never by message', async () => {
  const api = (error: string) => createApiClient({ url: URL, getIdToken: () => 't', fetchFn: fakeFetch(() => ({ json: { ok: false, error } })).fetchFn });

  await expect(api('unauthenticated').history()).rejects.toBeInstanceOf(AuthError);
  await expect(api('not_member').history()).rejects.toBeInstanceOf(NotMemberError);
  await expect(api('conflict').history()).rejects.toMatchObject({ code: 'conflict' });
  await expect(api('server_error').history()).rejects.toBeInstanceOf(ApiError);
});

test('an answer that is not the script\'s JSON (e.g. a Google sign-in page) is a bad response', async () => {
  const api = createApiClient({ url: URL, getIdToken: () => 't', fetchFn: fakeFetch(() => ({ text: '<html>Sign in</html>' })).fetchFn });

  await expect(api.whoami()).rejects.toMatchObject({ code: 'bad_response' });
});

test('an HTTP error is an ApiError; a network failure stays a network failure (offline)', async () => {
  const http = createApiClient({ url: URL, getIdToken: () => 't', fetchFn: fakeFetch(() => ({ status: 503, json: {} })).fetchFn });
  const offline = createApiClient({ url: URL, getIdToken: () => 't', fetchFn: fakeFetch(() => new TypeError('Failed to fetch')).fetchFn });

  await expect(http.whoami()).rejects.toMatchObject({ code: 'http_503' });
  await expect(offline.whoami()).rejects.toBeInstanceOf(TypeError);
});

test('with no web app URL configured, it fails clearly without a request', async () => {
  const { fetchFn, calls } = fakeFetch(() => ({ json: { ok: true } }));

  await expect(createApiClient({ url: '', getIdToken: () => 't', fetchFn }).whoami()).rejects.toMatchObject({ code: 'not_configured' });
  expect(calls).toEqual([]);
});

test('a request can use a given token instead of the current one (a snapshot for one account)', async () => {
  const { fetchFn, calls } = fakeFetch(() => ({ json: { ok: true, saved: true, workouts: [], items: [], nextCursor: null } }));
  const api = createApiClient({ url: URL, getIdToken: () => 'current-token', fetchFn });

  await api.saveWorkout(WORKOUT, 'snapshot-token');
  await api.history('snapshot-token');
  await api.feed(null, 'snapshot-token');

  expect(calls.map((c) => c.body.idToken)).toEqual(['snapshot-token', 'snapshot-token', 'snapshot-token']);
});
