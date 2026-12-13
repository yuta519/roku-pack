import { ApiError, AuthError, createApiClient, NotMemberError } from '../src/api-client';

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

test('save, history and feed send what each action needs', async () => {
  const { fetchFn, calls } = fakeFetch((body) =>
    body.action === 'feed' ? { json: { ok: true, items: [], nextCursor: null } } : body.action === 'history' ? { json: { ok: true, workouts: [], sets: [] } } : { json: { ok: true, saved: true } },
  );
  const api = createApiClient({ url: URL, getIdToken: () => 'id-token', fetchFn });
  const entry = { id: 'e1', date: '2026-12-12', raw_text: 'x', created_at: '2026-12-12T10:00:00-05:00' };

  await api.save(entry);
  expect(await api.history()).toEqual({ workouts: [], sets: [] });
  expect(await api.feed('123|e1')).toEqual({ items: [], nextCursor: null });

  expect(calls.map((c) => c.body)).toEqual([
    { action: 'save', idToken: 'id-token', entry },
    { action: 'history', idToken: 'id-token' },
    { action: 'feed', idToken: 'id-token', cursor: '123|e1' },
  ]);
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
  const { fetchFn, calls } = fakeFetch(() => ({ json: { ok: true, saved: true, workouts: [], sets: [], items: [], nextCursor: null } }));
  const api = createApiClient({ url: URL, getIdToken: () => 'current-token', fetchFn });

  await api.save({ id: 'e1', date: '2026-12-12', raw_text: 'x', created_at: '2026-12-12T10:00:00-05:00' }, 'snapshot-token');
  await api.history('snapshot-token');
  await api.feed(null, 'snapshot-token');

  expect(calls.map((c) => c.body.idToken)).toEqual(['snapshot-token', 'snapshot-token', 'snapshot-token']);
});
