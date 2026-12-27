import AsyncStorage from '@react-native-async-storage/async-storage';

import { type AnalyticsCardConfig, MAX_CARD_TITLE_CHARS } from '@/domain/analytics-cards';
import { loadCustomAnalyticsCards, saveCustomAnalyticsCards } from '@/infra/analytics-cards-storage';
import { getSession } from '@/infra/auth';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('@/infra/auth', () => ({
  getSession: jest.fn(),
}));

const mockGetSession = getSession as jest.MockedFunction<typeof getSession>;

const setSignedInSub = (sub: string | null) => {
  mockGetSession.mockReturnValue(sub ? { sub, email: `${sub}@example.com`, token: 'tok', generation: 1 } : null);
};

beforeEach(async () => {
  await AsyncStorage.clear();
  mockGetSession.mockReset();
});

test('isolates saved analytics cards per user session sub', async () => {
  const userACards: AnalyticsCardConfig[] = [{ id: 'c-a', title: 'Upper', exerciseIds: ['bench'] }];
  const userBCards: AnalyticsCardConfig[] = [{ id: 'c-b', title: 'Lower', exerciseIds: ['squat', 'dl'] }];

  setSignedInSub('user-a');
  await saveCustomAnalyticsCards(userACards);

  setSignedInSub('user-b');
  expect(await loadCustomAnalyticsCards()).toEqual([]);
  await saveCustomAnalyticsCards(userBCards);

  setSignedInSub('user-a');
  expect(await loadCustomAnalyticsCards()).toEqual(userACards);

  setSignedInSub('user-b');
  expect(await loadCustomAnalyticsCards()).toEqual(userBCards);
});

test('sanitizes cards on save and returns the cleaned list', async () => {
  setSignedInSub('user-a');
  const dirty: AnalyticsCardConfig[] = [
    {
      id: ' card-1 ',
      title: `  ${'X'.repeat(MAX_CARD_TITLE_CHARS + 5)}  `,
      isBig3: true,
      exerciseIds: ['ex1', 'ex1', ' ', 'ex2'],
    },
    { id: 'card-1', title: 'Duplicate id', exerciseIds: ['ex3'] },
    { id: 'empty', title: 'No exercises', exerciseIds: [] },
  ];

  const saved = await saveCustomAnalyticsCards(dirty);
  const expected: AnalyticsCardConfig[] = [
    { id: 'card-1', title: 'X'.repeat(MAX_CARD_TITLE_CHARS), exerciseIds: ['ex1', 'ex2'] },
  ];

  expect(saved).toEqual(expected);
  expect(await loadCustomAnalyticsCards()).toEqual(expected);
});

test('returns empty array and does not write when signed out', async () => {
  setSignedInSub(null);
  const cards: AnalyticsCardConfig[] = [{ id: 'c1', title: 'Push', exerciseIds: ['bench'] }];

  const saved = await saveCustomAnalyticsCards(cards);
  expect(saved).toEqual(cards);
  expect(await AsyncStorage.getAllKeys()).toEqual([]);
  expect(await loadCustomAnalyticsCards()).toEqual([]);
});

test('returns empty array when stored JSON is corrupt or invalid', async () => {
  setSignedInSub('user-a');
  await AsyncStorage.setItem('roku-pack.analyticsCards.user-a', '{not valid json');
  expect(await loadCustomAnalyticsCards()).toEqual([]);

  await AsyncStorage.setItem('roku-pack.analyticsCards.user-a', JSON.stringify({ not: 'an array' }));
  expect(await loadCustomAnalyticsCards()).toEqual([]);

  await AsyncStorage.setItem(
    'roku-pack.analyticsCards.user-a',
    JSON.stringify([{ id: '', title: 'Bad', exerciseIds: [] }]),
  );
  expect(await loadCustomAnalyticsCards()).toEqual([]);
});
