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
  expect(calls[0].init).toMatchObject({
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
  });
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
  const api = createApiClient({
    url: URL,
    getIdToken: () => 't',
    fetchFn: fakeFetch(() => ({ json: { ok: true } })).fetchFn,
  });

  await expect(api.addExercise(ROW)).rejects.toMatchObject({ code: 'bad_response' });
});

test('no token: AuthError without calling the script', async () => {
  const { fetchFn, calls } = fakeFetch(() => ({ json: { ok: true } }));

  await expect(createApiClient({ url: URL, getIdToken: () => null, fetchFn }).whoami()).rejects.toBeInstanceOf(
    AuthError,
  );
  expect(calls).toEqual([]);
});

test('error codes map to error types by code, never by message', async () => {
  const api = (error: string) =>
    createApiClient({
      url: URL,
      getIdToken: () => 't',
      fetchFn: fakeFetch(() => ({ json: { ok: false, error } })).fetchFn,
    });

  await expect(api('unauthenticated').history()).rejects.toBeInstanceOf(AuthError);
  await expect(api('not_member').history()).rejects.toBeInstanceOf(NotMemberError);
  await expect(api('conflict').history()).rejects.toMatchObject({ code: 'conflict' });
  await expect(api('server_error').history()).rejects.toBeInstanceOf(ApiError);
});

test("an answer that is not the script's JSON (e.g. a Google sign-in page) is a bad response", async () => {
  const api = createApiClient({
    url: URL,
    getIdToken: () => 't',
    fetchFn: fakeFetch(() => ({ text: '<html>Sign in</html>' })).fetchFn,
  });

  await expect(api.whoami()).rejects.toMatchObject({ code: 'bad_response' });
});

test('an HTTP error is an ApiError; a network failure stays a network failure (offline)', async () => {
  const http = createApiClient({
    url: URL,
    getIdToken: () => 't',
    fetchFn: fakeFetch(() => ({ status: 503, json: {} })).fetchFn,
  });
  const offline = createApiClient({
    url: URL,
    getIdToken: () => 't',
    fetchFn: fakeFetch(() => new TypeError('Failed to fetch')).fetchFn,
  });

  await expect(http.whoami()).rejects.toMatchObject({ code: 'http_503' });
  await expect(offline.whoami()).rejects.toBeInstanceOf(TypeError);
});

test('with no web app URL configured, it fails clearly without a request', async () => {
  const { fetchFn, calls } = fakeFetch(() => ({ json: { ok: true } }));

  await expect(createApiClient({ url: '', getIdToken: () => 't', fetchFn }).whoami()).rejects.toMatchObject({
    code: 'not_configured',
  });
  expect(calls).toEqual([]);
});

test('a request can use a given token instead of the current one (a snapshot for one account)', async () => {
  const { fetchFn, calls } = fakeFetch(() => ({
    json: { ok: true, saved: true, workouts: [], items: [], nextCursor: null },
  }));
  const api = createApiClient({ url: URL, getIdToken: () => 'current-token', fetchFn });

  await api.saveWorkout(WORKOUT, 'snapshot-token');
  await api.history('snapshot-token');
  await api.feed(null, 'snapshot-token');

  expect(calls.map((c) => c.body.idToken)).toEqual(['snapshot-token', 'snapshot-token', 'snapshot-token']);
});

test('training plan methods send expected actions, payloads, and parse responses', async () => {
  const plan = {
    id: 'p1',
    title: 'Upper Body',
    notes: 'Heavy day',
    exercises: [
      {
        exercise_id: 'x1',
        exercise: 'Bench Press',
        category: 'chest' as const,
        target_sets: 4,
        target_reps: 6,
        target_weight_kg: 80,
      },
    ],
    source: 'manual' as const,
    created_at: '2026-12-20T10:00:00Z',
    updated_at: '2026-12-20T10:00:00Z',
  };
  const createInput = {
    title: 'Upper Body',
    notes: 'Heavy day',
    exercises: [{ exercise_id: 'x1', target_sets: 4, target_reps: 6, target_weight_kg: 80 }],
    source: 'manual' as const,
  };
  const replies: Record<string, unknown> = {
    listTrainingPlans: { ok: true, plans: [plan] },
    createTrainingPlan: { ok: true, plan },
    deleteTrainingPlan: { ok: true },
  };
  const { fetchFn, calls } = fakeFetch((body) => ({ json: replies[body.action] }));
  const api = createApiClient({ url: URL, getIdToken: () => 'id-token', fetchFn });

  expect(await api.listTrainingPlans()).toEqual([plan]);
  expect(await api.createTrainingPlan(createInput)).toEqual(plan);
  await api.deleteTrainingPlan('p1');

  expect(calls.map((c) => c.body)).toEqual([
    { action: 'listTrainingPlans', idToken: 'id-token' },
    { action: 'createTrainingPlan', idToken: 'id-token', ...createInput },
    { action: 'deleteTrainingPlan', idToken: 'id-token', planId: 'p1' },
  ]);

  const badApi = createApiClient({
    url: URL,
    getIdToken: () => 't',
    fetchFn: fakeFetch(() => ({ json: { ok: true } })).fetchFn,
  });
  expect(await badApi.listTrainingPlans()).toEqual([]);
  await expect(badApi.createTrainingPlan(createInput)).rejects.toMatchObject({ code: 'bad_response' });
});

test('partner progress and skin methods normalize server payloads', async () => {
  const replies: Record<string, unknown> = {
    getPartnerProgress: {
      ok: true,
      progress: {
        bear: { xp: 120.8, active_skin: 'suit' },
        fox: { xp: -10, activeSkin: 'classic' },
        owl: { xp: Number.NaN, active_skin: 'other' },
        unknown_species: { xp: 500, active_skin: 'suit' },
      },
    },
    setPartnerSkin: { ok: true, xp: 250.4, active_skin: 'suit' },
  };
  const { fetchFn, calls } = fakeFetch((body) => ({ json: replies[body.action] }));
  const api = createApiClient({ url: URL, getIdToken: () => 'id-token', fetchFn });

  expect(await api.getPartnerProgress()).toEqual({
    bear: { species: 'bear', xp: 120, activeSkin: 'suit' },
    fox: { species: 'fox', xp: 0, activeSkin: 'classic' },
    owl: { species: 'owl', xp: 0, activeSkin: 'classic' },
  });
  expect(await api.setPartnerSkin('bear', 'suit')).toEqual({ species: 'bear', xp: 250, activeSkin: 'suit' });

  expect(calls.map((c) => c.body)).toEqual([
    { action: 'getPartnerProgress', idToken: 'id-token' },
    { action: 'setPartnerSkin', idToken: 'id-token', species: 'bear', skin: 'suit' },
  ]);
});

test('savePushSubscription sends payload and parses status response', async () => {
  const input = {
    endpoint: 'https://push.example.com/sub/123',
    p256dh: 'p256dh-key',
    auth: 'auth-key',
    user_agent: 'JestTest/1.0',
  };
  const { fetchFn, calls } = fakeFetch(() => ({ json: { ok: true, subscribed: true, count: 2 } }));
  const api = createApiClient({ url: URL, getIdToken: () => 'id-token', fetchFn });

  expect(await api.savePushSubscription(input)).toEqual({ subscribed: true, count: 2 });
  expect(calls[0].body).toEqual({ action: 'savePushSubscription', idToken: 'id-token', ...input });
});

test('MCP token methods send expected actions, payloads, and validate responses', async () => {
  const record = {
    id: 'tok-1',
    label: 'Claude Desktop',
    prefix: 'rk_abc',
    scopes: 'read' as const,
    created_at: '2026-12-20T10:00:00Z',
    last_used_at: null,
    revoked_at: null,
  };
  const replies: Record<string, unknown> = {
    createMcpToken: { ok: true, token: 'rk_secret_token', record },
    listMcpTokens: { ok: true, tokens: [record] },
    revokeMcpToken: { ok: true },
  };
  const { fetchFn, calls } = fakeFetch((body) => ({ json: replies[body.action] }));
  const api = createApiClient({ url: URL, getIdToken: () => 'id-token', fetchFn });

  expect(await api.createMcpToken('Claude Desktop', 'read')).toEqual({ token: 'rk_secret_token', record });
  expect(await api.listMcpTokens()).toEqual([record]);
  await api.revokeMcpToken('tok-1');

  expect(calls.map((c) => c.body)).toEqual([
    { action: 'createMcpToken', idToken: 'id-token', label: 'Claude Desktop', scopes: 'read' },
    { action: 'listMcpTokens', idToken: 'id-token' },
    { action: 'revokeMcpToken', idToken: 'id-token', tokenId: 'tok-1' },
  ]);

  const badApi = createApiClient({
    url: URL,
    getIdToken: () => 't',
    fetchFn: fakeFetch(() => ({ json: { ok: true } })).fetchFn,
  });
  await expect(badApi.createMcpToken('Bad', 'read')).rejects.toMatchObject({ code: 'bad_response' });
  expect(await badApi.listMcpTokens()).toEqual([]);
});

test('getPartnerProgress and setPartnerSkin preserve hoodie and fall back to classic on unknown skins', async () => {
  const replies: Record<string, unknown> = {
    getPartnerProgress: {
      ok: true,
      progress: {
        bear: { xp: 10, active_skin: 'hoodie' },
        fox: { xp: 20, activeSkin: 'hoodie' },
        owl: { xp: 30, active_skin: 'mystery' },
      },
    },
  };
  let setSkinReply: Record<string, unknown> = { ok: true, xp: 40, active_skin: 'hoodie' };
  const { fetchFn, calls } = fakeFetch((body) => ({
    json: body.action === 'setPartnerSkin' ? setSkinReply : replies[body.action],
  }));
  const api = createApiClient({ url: URL, getIdToken: () => 'id-token', fetchFn });

  expect(await api.getPartnerProgress()).toEqual({
    bear: { species: 'bear', xp: 10, activeSkin: 'hoodie' },
    fox: { species: 'fox', xp: 20, activeSkin: 'hoodie' },
    owl: { species: 'owl', xp: 30, activeSkin: 'classic' },
  });
  expect(await api.setPartnerSkin('bear', 'hoodie')).toEqual({ species: 'bear', xp: 40, activeSkin: 'hoodie' });

  setSkinReply = { ok: true, xp: 50, active_skin: 'mystery' };
  expect(await api.setPartnerSkin('bear', 'hoodie')).toEqual({ species: 'bear', xp: 50, activeSkin: 'classic' });

  expect(calls.map((c) => c.body)).toEqual([
    { action: 'getPartnerProgress', idToken: 'id-token' },
    { action: 'setPartnerSkin', idToken: 'id-token', species: 'bear', skin: 'hoodie' },
    { action: 'setPartnerSkin', idToken: 'id-token', species: 'bear', skin: 'hoodie' },
  ]);
});
