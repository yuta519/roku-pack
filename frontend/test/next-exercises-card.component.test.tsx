jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

import type { LastTime } from '@/domain/last-time';
import type { Exercise, WorkoutCard } from '@/infra/api-client';
import { EN, JA } from '@/ui/i18n';
import { createHookHarness } from './component-harness';

const mockHooks = createHookHarness();
let mockLanguage: 'en-US' | 'ja-JP' = 'en-US';

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    useState: (initial: unknown) => mockHooks.hooks.useState((initial === false ? true : initial) as never),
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
      categoryLabel: (cat: string) => cat,
    }),
  };
});

jest.mock('@/ui/styles', () => ({
  useStyles: () => new Proxy({}, { get: (_target, prop) => prop }),
}));

jest.mock('react-native', () => ({
  Image: 'Image',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  Text: 'Text',
  View: 'View',
}));

import { NextExercisesCard } from '@/features/log/NextExercisesCard';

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

const BENCH: Exercise = { id: 'bench', category: 'chest', name: 'Bench Press', name_ja: 'ベンチプレス' };

function makeHistory(reps: [number, number, number]): WorkoutCard[] {
  const dates = ['2026-12-10T10:00:00Z', '2026-12-17T10:00:00Z', '2026-12-24T10:00:00Z'];
  return dates.map((iso, i) => ({
    id: `w${i + 1}`,
    date: iso.slice(0, 10),
    started_at: iso,
    finished_at: iso,
    sets: [
      { exercise_id: 'bench', exercise: 'Bench Press', category: 'chest', position: 1, weight_kg: 80, reps: reps[i] },
    ],
    voice_notes: [],
  }));
}

describe('NextExercisesCard coaching cues', () => {
  beforeEach(() => {
    mockLanguage = 'en-US';
    mockHooks.reset();
  });

  test('shows deterministic coaching cue in EN when sufficient history exists', () => {
    const tree = NextExercisesCard({
      category: 'chest',
      onSelectCategory: jest.fn(),
      suggestions: [BENCH],
      lastTime: new Map<string, LastTime>(),
      aliases: {},
      language: 'en-US',
      weightUnit: 'kg',
      skippedCount: 0,
      onPickExercise: jest.fn(),
      onSkipExercise: jest.fn(),
      onResetSkipped: jest.fn(),
      onSkipToday: jest.fn(),
      historyCards: makeHistory([10, 11, 12]),
    });
    const text = collectText(tree).join(' ');
    expect(text).toContain('Coach: 82.5 kg × 8 (bump)');
  });

  test('shows JA coaching cue with custom rep range override', () => {
    mockLanguage = 'ja-JP';
    const tree = NextExercisesCard({
      category: 'chest',
      onSelectCategory: jest.fn(),
      suggestions: [BENCH],
      lastTime: new Map<string, LastTime>(),
      aliases: {},
      language: 'ja-JP',
      weightUnit: 'kg',
      skippedCount: 0,
      onPickExercise: jest.fn(),
      onSkipExercise: jest.fn(),
      onResetSkipped: jest.fn(),
      onSkipToday: jest.fn(),
      historyCards: makeHistory([6, 7, 8]),
      repRanges: { bench: { minReps: 5, maxReps: 8 } },
    });
    const text = collectText(tree).join(' ');
    expect(text).toContain('提案: 82.5 kg × 5 (増量)');
  });

  test('falls back to existing subtitle when history is insufficient', () => {
    const tree = NextExercisesCard({
      category: 'chest',
      onSelectCategory: jest.fn(),
      suggestions: [BENCH],
      lastTime: new Map<string, LastTime>(),
      aliases: {},
      language: 'en-US',
      weightUnit: 'kg',
      skippedCount: 0,
      onPickExercise: jest.fn(),
      onSkipExercise: jest.fn(),
      onResetSkipped: jest.fn(),
      onSkipToday: jest.fn(),
      historyCards: [],
    });
    const text = collectText(tree).join(' ');
    expect(text).toContain(EN.newExerciseHint);
    expect(text).not.toContain('Coach:');
    expect(JA.nextExCueBump).toContain('提案:');
  });
});
