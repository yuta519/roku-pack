jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

import { EN, JA } from '@/ui/i18n';
import { createHookHarness } from './component-harness';

const mockHooks = createHookHarness();
let mockLanguage: 'en-US' | 'ja-JP' = 'ja-JP';
const mockGetCachedPet = jest.fn(async () => ({ species: 'shiba', name: 'Roku' }));
const mockGetCachedPartnerProgress = jest.fn(async () => ({
  shiba: { species: 'shiba', xp: 455, activeSkin: 'hoodie' },
}));
const mockLoadPet = jest.fn(async () => ({ pet: { species: 'shiba', name: 'Roku' } }));
const mockLoadPartnerProgress = jest.fn(async () => ({
  progress: {
    shiba: { species: 'shiba', xp: 455, activeSkin: 'hoodie' },
  },
}));
const mockLoadHistory = jest.fn(async () => ({ rows: { workouts: [] } }));

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    useState: (initial: unknown) => mockHooks.hooks.useState(initial as never),
    useEffect: (effect: () => undefined | (() => void), deps?: readonly unknown[]) =>
      mockHooks.hooks.useEffect(effect, deps),
    useRef: (initial: unknown) => mockHooks.hooks.useRef(initial),
    useMemo: (factory: () => unknown, deps: readonly unknown[]) => mockHooks.hooks.useMemo(factory, deps),
    useCallback: (fn: unknown, deps: readonly unknown[]) => mockHooks.hooks.useCallback(fn, deps),
  };
});

jest.mock('@/infra/services', () => ({
  services: {
    getCachedPet: () => mockGetCachedPet(),
    getCachedPartnerProgress: () => mockGetCachedPartnerProgress(),
    loadPet: () => mockLoadPet(),
    loadPartnerProgress: () => mockLoadPartnerProgress(),
    loadHistory: () => mockLoadHistory(),
  },
}));

jest.mock('@/ui/i18n', () => {
  const actual = jest.requireActual('@/ui/i18n');
  return {
    ...actual,
    useI18n: () => ({
      language: mockLanguage,
      locale: mockLanguage === 'ja-JP' ? 'ja' : 'en',
      t: (key: string) => {
        const dict = mockLanguage === 'ja-JP' ? actual.JA : actual.EN;
        return dict[key] ?? key;
      },
    }),
  };
});

jest.mock('@/ui/styles', () => ({
  useStyles: () => new Proxy({}, { get: () => ({}) }),
}));

import { ProgressModal } from '@/ui/ProgressModal';
import { collectText } from './component-harness';

async function flushAsync() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe('ProgressModal skin labels (issue 99)', () => {
  beforeEach(() => {
    mockHooks.reset();
    jest.clearAllMocks();
  });

  test('renders Classic / Suit / Hoodie buttons and active Hoodie label in Japanese', async () => {
    mockLanguage = 'ja-JP';
    mockHooks.render(() => ProgressModal({ visible: true, onClose: jest.fn() }));
    mockHooks.flushEffects();
    await flushAsync();
    const tree = mockHooks.render(() => ProgressModal({ visible: true, onClose: jest.fn() }));
    const text = collectText(tree);

    expect(text).toContain(JA.skinClassic);
    expect(text).toContain(JA.skinSuit);
    expect(text).toContain(JA.skinHoodie);
    expect(text).toContain(`現在のスキン: ${JA.skinHoodie}`);
  });

  test('renders Classic / Suit / Hoodie buttons and active Hoodie label in English', async () => {
    mockLanguage = 'en-US';
    mockHooks.render(() => ProgressModal({ visible: true, onClose: jest.fn() }));
    mockHooks.flushEffects();
    await flushAsync();
    const tree = mockHooks.render(() => ProgressModal({ visible: true, onClose: jest.fn() }));
    const text = collectText(tree);

    expect(text).toContain(EN.skinClassic);
    expect(text).toContain(EN.skinSuit);
    expect(text).toContain(EN.skinHoodie);
    expect(text).toContain(`Skin: ${EN.skinHoodie}`);
  });
});
