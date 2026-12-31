jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

import { computeBadgesAndCollection } from '@/domain/badges';
import { darkTheme, lightTheme } from '@/ui/theme';

let mockLanguage: 'en-US' | 'ja-JP' = 'en-US';
let mockTheme = lightTheme;

jest.mock('@/ui/i18n', () => ({
  useI18n: () => ({
    language: mockLanguage,
    locale: mockLanguage === 'ja-JP' ? 'ja' : 'en',
    t: (key: string) => key,
  }),
}));

jest.mock('@/ui/theme', () => {
  const actual = jest.requireActual('@/ui/theme');
  return {
    ...actual,
    useTheme: () => mockTheme,
  };
});

jest.mock('@/ui/styles', () => ({
  useStyles: () => new Proxy({}, { get: (_target, prop) => prop }),
}));

jest.mock('react-native', () => ({
  Image: 'Image',
  Modal: 'Modal',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  Text: 'Text',
  View: 'View',
}));

import { BadgesModal } from '@/features/pet/BadgesModal';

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

describe('BadgesModal grouping and progress labels', () => {
  const now = new Date('2026-12-30T12:00:00.000Z');

  beforeEach(() => {
    mockLanguage = 'en-US';
    mockTheme = lightTheme;
  });

  test('renders grouped badge categories with earned counters and to go labels in EN', () => {
    const summary = computeBadgesAndCollection(
      [
        {
          date: '2026-12-29',
          started_at: '2026-12-29T10:00:00.000Z',
          sets: [{ exercise_id: 'bench', exercise: 'Bench', category: 'chest', position: 1, reps: 10, weight_kg: 60 }],
        },
      ],
      now,
    );
    const tree = BadgesModal({ visible: true, summary, pet: { species: 'shiba', name: 'Roku' }, onClose: jest.fn() });
    const text = collectText(tree).join(' ');

    expect(text).toContain('Training Days');
    expect(text).toContain('Levels');
    expect(text).toContain('Workouts & Sets');
    expect(text).toContain('Strength & Consistency');
    expect(text).toContain('0 / 6 earned');
    expect(text).toContain('1 / 10 · 9 to go');
  });

  test('renders localized JA category headers, earned counters, and remaining labels', () => {
    mockLanguage = 'ja-JP';
    mockTheme = darkTheme;
    const summary = computeBadgesAndCollection(
      [
        {
          date: '2026-12-29',
          started_at: '2026-12-29T10:00:00.000Z',
          sets: [{ exercise_id: 'bench', exercise: 'Bench', category: 'chest', position: 1, reps: 10, weight_kg: 60 }],
        },
      ],
      now,
    );
    const tree = BadgesModal({ visible: true, summary, pet: { species: 'shiba', name: 'Roku' }, onClose: jest.fn() });
    const text = collectText(tree).join(' ');

    expect(text).toContain('トレーニング日数');
    expect(text).toContain('レベル');
    expect(text).toContain('0 / 6 獲得');
    expect(text).toContain('1 / 10・あと9');
  });
});
