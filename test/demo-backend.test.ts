import { createApiClient, NotMemberError } from '../src/api-client';
import { createDemoBackend } from '../src/demo/demo-backend';
import { makeDemoIdToken } from '../src/demo/demo-identity';
import { makeEntry } from '../src/entry';

const NOW = Date.parse('2026-12-12T20:00:00Z');

function setup() {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
  let online = true;
  const open = () => {
    const backend = createDemoBackend(storage, () => online, () => NOW);
    const api = createApiClient({ url: 'demo', getIdToken: () => makeDemoIdToken(NOW), fetchFn: backend.fetch });
    return { backend, api };
  };
  return { data, open, goOffline: () => (online = false) };
}

test('runs the real backend rules: the demo user is a member and sees the fake friends in the feed', async () => {
  const { api } = setup().open();

  expect(await api.whoami()).toEqual({ displayName: 'Demo You' });
  const feed = await api.feed();
  expect(new Set(feed.items.map((i) => i.author))).toEqual(new Set(['Kai (demo)', 'Mio (demo)']));
  expect(feed.items.some((i) => i.sets.length > 0) && feed.items.some((i) => i.sets.length === 0)).toBe(true);
});

test("a saved entry shows in History and in the feed as the user's own, and survives a reload", async () => {
  const t = setup();
  const { api } = t.open();
  const entry = { ...makeEntry('Squat: 5×100kg', new Date(NOW), 'aaaaaaaa-0000-4000-8000-000000000001'), sets: [{ exercise: 'Squat', set: 1, reps: 5, weight_kg: 100 }] };

  await api.save(entry);

  const again = t.open().api;
  expect((await again.history()).workouts.map((w) => w.id)).toEqual(['aaaaaaaa-0000-4000-8000-000000000001']);
  expect((await again.feed()).items[0]).toMatchObject({ id: 'aaaaaaaa-0000-4000-8000-000000000001', isYou: true });
});

test('a token that is not a demo token is refused, like a bad Google token', async () => {
  const { backend } = setup().open();
  const api = createApiClient({ url: 'demo', getIdToken: () => 'x'.repeat(40), fetchFn: backend.fetch });

  await expect(api.whoami()).rejects.toThrow('unauthenticated');
});

test('"Remove me from members" makes the next request not_member; adding back works again', async () => {
  const { backend, api } = setup().open();

  backend.setMember(false);
  await expect(api.whoami()).rejects.toBeInstanceOf(NotMemberError);
  backend.setMember(true);
  expect(await api.whoami()).toEqual({ displayName: 'Demo You' });
});

test('"Fail next send" fails only the next save, not reads', async () => {
  const { backend, api } = setup().open();
  const entry = makeEntry('row 40', new Date(NOW), 'aaaaaaaa-0000-4000-8000-000000000002');

  backend.failNextSend();
  await api.feed();
  await expect(api.save(entry)).rejects.toMatchObject({ code: 'server_error' });
  await api.save(entry);
  expect((await api.history()).workouts).toHaveLength(1);
});

test('offline, every call fails like a phone with no signal', async () => {
  const t = setup();
  const { api } = t.open();
  t.goOffline();

  await expect(api.whoami()).rejects.toBeInstanceOf(TypeError);
});

test('old or broken demo data starts the demo fresh', async () => {
  const t = setup();
  t.data.set('demo.roku-pack.db', '{broken');

  expect(await t.open().api.whoami()).toEqual({ displayName: 'Demo You' });
});
