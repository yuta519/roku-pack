import { withKeyPrefix } from '../src/demo/demo-storage';

test('keeps demo data under its own keys, apart from real data', async () => {
  const data = new Map<string, string>([['roku-pack.outbox', 'real']]);
  const storage = {
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      data.set(key, value);
    },
  };
  const demoStorage = withKeyPrefix(storage, 'demo.');

  expect(await demoStorage.getItem('roku-pack.outbox')).toBeNull();
  await demoStorage.setItem('roku-pack.outbox', 'demo');

  expect(data.get('roku-pack.outbox')).toBe('real');
  expect(data.get('demo.roku-pack.outbox')).toBe('demo');
  expect(await demoStorage.getItem('roku-pack.outbox')).toBe('demo');
});
