// Starting demo mode on old demo data: the store resets, the sheet id is cleared, queued notes stay.
import { makeEntry } from '../src/entry';

const data = new Map<string, string>();
const localStorageFake = {
  getItem: (key: string) => data.get(key) ?? null,
  setItem: (key: string, value: string) => void data.set(key, value),
  removeItem: (key: string) => void data.delete(key),
};

// On the web AsyncStorage is browser storage, the same store the demo sheets use.
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (key: string) => localStorageFake.getItem(key),
  setItem: async (key: string, value: string) => localStorageFake.setItem(key, value),
}));
jest.mock('../src/auth', () => ({ getAccessToken: () => 'demo-token', clearAccessToken: jest.fn() }));
jest.mock('../src/connectivity', () => ({ isOnline: () => true }));

const waitingNote = makeEntry('squat 80 5x5', new Date('2026-12-11T12:00:00Z'), 'queued-1');

beforeAll(() => {
  (globalThis as any).localStorage = localStorageFake;
  process.env.EXPO_PUBLIC_DEMO_MODE = 'true';
});
afterAll(() => {
  delete process.env.EXPO_PUBLIC_DEMO_MODE;
});

function startApp(): typeof import('../src/services') {
  let services!: typeof import('../src/services');
  jest.isolateModules(() => {
    services = require('../src/services');
  });
  return services;
}

test('old demo data: no sheet id, so Sign in reconnects; the queued note is kept and sent', async () => {
  data.clear();
  data.set('demo.roku-pack.sheets', JSON.stringify([{ id: 'sheet-1', trashed: false, tab: 'workouts', rows: [['id']] }]));
  data.set('demo.roku-pack.sheetId', 'sheet-1');
  data.set('demo.roku-pack.outbox', JSON.stringify([waitingNote]));

  const services = startApp();

  expect(await services.getSheetId()).toBeNull();
  expect(await services.outbox.list()).toEqual([waitingNote]);

  await services.connectSheet();
  expect(await services.syncOutbox()).toBe('done');
  expect(await services.sheetsClient.readEntries((await services.getSheetId())!)).toEqual([waitingNote]);
});

test('current demo data keeps its sheet id', async () => {
  data.clear();
  data.set('demo.roku-pack.sheets', JSON.stringify([{ id: 'sheet-1', name: 'Roku Pack Workout Log', trashed: false, tabs: { workouts: [['id']] } }]));
  data.set('demo.roku-pack.sheetId', 'sheet-1');

  const services = startApp();

  expect(await services.getSheetId()).toBe('sheet-1');
});
