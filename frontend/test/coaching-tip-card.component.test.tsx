jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

import type { ExerciseCoachingResult } from '@/domain/coaching';
import { EN, JA } from '@/ui/i18n';
import { darkTheme, lightTheme } from '@/ui/theme';
import { createHookHarness } from './component-harness';

const mockHooks = createHookHarness();
let mockLanguage: 'en-US' | 'ja-JP' = 'en-US';
let mockTheme = lightTheme;

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    useState: (initial: unknown) => mockHooks.hooks.useState(initial as never),
    useEffect: (effect: () => undefined | (() => void), deps?: readonly unknown[]) =>
      mockHooks.hooks.useEffect(effect, deps),
    useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  };
});

jest.mock('@/ui/i18n', () => {
  const actual = jest.requireActual('@/ui/i18n');
  return {
    ...actual,
    useI18n: () => ({
      language: mockLanguage,
      locale: mockLanguage === 'ja-JP' ? 'ja' : 'en',
      t: (key: keyof typeof EN, params?: Record<string, string | number>) =>
        actual.t(mockLanguage === 'ja-JP' ? 'ja' : 'en', key, params),
    }),
  };
});

jest.mock('@/ui/theme', () => {
  const actual = jest.requireActual('@/ui/theme');
  return {
    ...actual,
    useTheme: () => mockTheme,
  };
});

jest.mock('@/ui/styles', () => {
  const actual = jest.requireActual('@/ui/styles');
  return {
    ...actual,
    useStyles: () => new Proxy({}, { get: (_target, prop) => prop }),
  };
});

jest.mock('react-native', () => ({
  Image: 'Image',
  Pressable: 'Pressable',
  Text: 'Text',
  View: 'View',
}));

import { CoachingTipCard } from '@/features/pet/CoachingTipCard';

function collectText(node: unknown, out: string[] = []): string[] {
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node));
    return out;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectText(item, out);
    return out;
  }
  if (node && typeof node === 'object' && 'props' in node) {
    const props = (node as { props?: { children?: unknown } }).props;
    collectText(props?.children, out);
  }
  return out;
}

function makeCoaching(overrides: Partial<ExerciseCoachingResult> = {}): ExerciseCoachingResult {
  return {
    exerciseId: 'bench',
    status: 'ready_to_bump',
    unit: 'kg',
    workingWeightKg: 80,
    targetMinReps: 8,
    targetMaxReps: 12,
    recentSessions: [
      {
        workoutId: 'w1',
        date: '2026-12-10',
        startedAt: '2026-12-10T10:00:00Z',
        workingWeightKg: 80,
        topReps: 10,
        avgReps: 10,
        workingSetCount: 2,
      },
      {
        workoutId: 'w2',
        date: '2026-12-17',
        startedAt: '2026-12-17T10:00:00Z',
        workingWeightKg: 80,
        topReps: 11,
        avgReps: 11,
        workingSetCount: 2,
      },
      {
        workoutId: 'w3',
        date: '2026-12-24',
        startedAt: '2026-12-24T10:00:00Z',
        workingWeightKg: 80,
        topReps: 12,
        avgReps: 12,
        workingSetCount: 2,
      },
    ],
    suggestedWeightKg: 82.5,
    suggestedWeightDisplay: 82.5,
    suggestedReps: 8,
    repsToBeat: 0,
    easeWeightKg: null,
    easeWeightDisplay: null,
    ...overrides,
  };
}

describe('CoachingTipCard', () => {
  beforeEach(() => {
    mockLanguage = 'en-US';
    mockTheme = lightTheme;
  });

  test('renders null cleanly when coaching data is missing', () => {
    expect(CoachingTipCard({ coaching: null })).toBeNull();
    expect(CoachingTipCard({ coaching: undefined })).toBeNull();
  });

  test('renders ready_to_bump state in EN with 3-session rep labels and partner avatar', () => {
    const tree = CoachingTipCard({
      coaching: makeCoaching({ status: 'ready_to_bump' }),
      partner: { species: 'shiba', name: 'Roku' },
      skin: 'hoodie',
    });
    const text = collectText(tree).join(' ');
    expect(text).toContain(EN.coachingBadgeBump);
    expect(text).toContain('82.5 kg');
    expect(text).toContain('10');
    expect(text).toContain('11');
    expect(text).toContain('12');
  });

  test('renders keep_building state in JA', () => {
    mockLanguage = 'ja-JP';
    const tree = CoachingTipCard({
      coaching: makeCoaching({
        status: 'keep_building',
        suggestedWeightKg: 80,
        suggestedWeightDisplay: 80,
        suggestedReps: 11,
        repsToBeat: 1,
      }),
      partner: { species: 'bear', name: 'Kuma' },
      skin: 'suit',
    });
    const text = collectText(tree).join(' ');
    expect(text).toContain(JA.coachingBadgeBuild);
    expect(text).toContain('80 kg');
    expect(text).toContain('11');
  });

  test('renders hold_or_ease state in dark theme with ease weight', () => {
    mockTheme = darkTheme;
    const tree = CoachingTipCard({
      coaching: makeCoaching({
        status: 'hold_or_ease',
        suggestedWeightKg: 50,
        suggestedWeightDisplay: 50,
        suggestedReps: 9,
        easeWeightKg: 45,
        easeWeightDisplay: 45,
      }),
    });
    const text = collectText(tree).join(' ');
    expect(text).toContain(EN.coachingBadgeHold);
    expect(text).toContain('50 kg');
    expect(text).toContain('45 kg');
  });
});
