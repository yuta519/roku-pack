import { createApiClient, NotMemberError, type Workout } from '../src/api-client';
import { createDemoBackend } from '../src/demo/demo-backend';
import { makeDemoIdToken } from '../src/demo/demo-identity';

const NOW = Date.parse('2026-12-15T20:00:00Z');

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

const workout = async (api: ReturnType<ReturnType<typeof setup>['open']>['api'], id: string): Promise<Workout> => {
  const squat = (await api.exercises()).find((e) => e.name === 'Squat')!;
  return {
    id,
    date: '2026-12-15',
    started_at: '2026-12-15T13:00:00-05:00',
    finished_at: '2026-12-15T14:00:00-05:00',
    sets: [{ exercise_id: squat.id, position: 1, reps: 5, weight_kg: 100 }],
    voice_notes: [{ text: 'felt good', created_at: '2026-12-15T13:30:00-05:00' }],
  };
};

test('runs the real backend rules: the demo user is a member, with a catalog and the fake friends in the feed', async () => {
  const { api } = setup().open();

  expect(await api.whoami()).toEqual({ displayName: 'Demo You' });
  const categories = new Set((await api.exercises()).map((e) => e.category));
  expect(categories.size).toBeGreaterThanOrEqual(4);
  const feed = await api.feed();
  expect(new Set(feed.items.map((i) => i.author))).toEqual(new Set(['Kai (demo)', 'Mio (demo)']));
  expect(feed.items.some((i) => i.sets.length > 0) && feed.items.some((i) => i.voice_notes.length > 0)).toBe(true);
});

test("a saved Workout shows in History and in the feed as the user's own, and survives a reload", async () => {
  const t = setup();
  const { api } = t.open();
  const id = 'aaaaaaaa-0000-4000-8000-000000000001';

  await api.saveWorkout(await workout(api, id));

  const again = t.open().api;
  expect((await again.history()).workouts.map((w) => w.id)).toEqual([id]);
  expect((await again.feed()).items.find((i) => i.id === id)).toMatchObject({ isYou: true, author: 'Demo You' });
});

test('a token that is not a demo token is refused, like a bad Google token', async () => {
  const { backend } = setup().open();
  const api = createApiClient({ url: 'demo', getIdToken: () => 'x'.repeat(40), fetchFn: backend.fetch });

  await expect(api.whoami()).rejects.toThrow('unauthenticated');
});

test('"Remove me from members" makes the next request not_member; adding back keeps my Workouts', async () => {
  const { backend, api } = setup().open();
  const id = 'aaaaaaaa-0000-4000-8000-000000000003';
  await api.saveWorkout(await workout(api, id));

  backend.setMember(false);
  await expect(api.whoami()).rejects.toBeInstanceOf(NotMemberError);
  backend.setMember(true);
  expect(await api.whoami()).toEqual({ displayName: 'Demo You' });
  expect((await api.history()).workouts.map((w) => w.id)).toEqual([id]);
});

test('"Fail next send" fails only the next send, not reads', async () => {
  const { backend, api } = setup().open();
  const w = await workout(api, 'aaaaaaaa-0000-4000-8000-000000000002');

  backend.failNextSend();
  await api.feed();
  await expect(api.saveWorkout(w)).rejects.toMatchObject({ code: 'server_error' });
  await api.saveWorkout(w);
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

  t.data.set('demo.roku-pack.db', JSON.stringify({ members: [['email', 'display_name', 'joined_at', 'google_sub']], workouts: [], sets: [] }));
  expect((await t.open().api.exercises()).length).toBeGreaterThan(0);
});
