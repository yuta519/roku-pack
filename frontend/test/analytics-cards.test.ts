import {
  DEFAULT_BIG3_CARD,
  MAX_CARD_EXERCISES,
  MAX_CARD_TITLE_CHARS,
  MAX_CUSTOM_ANALYTICS_CARDS,
  resolveCardFeaturedLifts,
  sanitizeCustomAnalyticsCards,
} from '@/domain/analytics-cards';
import { computeStrengthDashboard, formatStrengthShareSummary } from '@/domain/strength-analytics';
import type { CardSet, Exercise, WorkoutCard } from '@/infra/api-client';

const ex = (id: string, name: string, category: Exercise['category'], name_ja?: string): Exercise => ({
  id,
  name,
  category,
  name_ja,
});

const s = (
  exercise_id: string,
  exercise: string,
  category: string,
  position: number,
  reps: number,
  weight_kg: number,
): CardSet => ({
  exercise_id,
  exercise,
  category,
  position,
  reps,
  weight_kg,
});

const card = (id: string, date: string, sets: CardSet[]): WorkoutCard => ({
  id,
  date,
  started_at: `${date}T18:00:00-05:00`,
  finished_at: `${date}T19:00:00-05:00`,
  sets,
  voice_notes: [],
});

describe('sanitizeCustomAnalyticsCards', () => {
  test('sanitizes valid cards, strips isBig3, trims titles, deduplicates exercises, and enforces caps', () => {
    const raw = [
      {
        id: ' c1 ',
        title: `  ${'A'.repeat(MAX_CARD_TITLE_CHARS + 10)}  `,
        isBig3: true,
        exerciseIds: ['ex1', 'ex1', ' ', 'ex2', 'ex3', 'ex4', 'ex5', 'ex6', 'ex7'],
      },
      { id: 'c1', title: 'Duplicate card id', exerciseIds: ['ex1'] },
      { id: '', title: 'Missing id', exerciseIds: ['ex1'] },
      { id: 'c2', title: '   ', exerciseIds: ['ex1'] },
      { id: 'c3', title: 'Empty exercises', exerciseIds: [] },
      null,
    ];

    const sanitized = sanitizeCustomAnalyticsCards(raw);
    expect(sanitized).toEqual([
      {
        id: 'c1',
        title: 'A'.repeat(MAX_CARD_TITLE_CHARS),
        exerciseIds: ['ex1', 'ex2', 'ex3', 'ex4', 'ex5', 'ex6'],
      },
    ]);
    expect(sanitized[0].isBig3).toBeUndefined();
    expect(sanitized[0].exerciseIds).toHaveLength(MAX_CARD_EXERCISES);
  });

  test('caps total number of custom cards at MAX_CUSTOM_ANALYTICS_CARDS', () => {
    const many = Array.from({ length: MAX_CUSTOM_ANALYTICS_CARDS + 5 }, (_, i) => ({
      id: `card-${i}`,
      title: `Card ${i}`,
      exerciseIds: ['ex1'],
    }));
    expect(sanitizeCustomAnalyticsCards(many)).toHaveLength(MAX_CUSTOM_ANALYTICS_CARDS);
  });
});

describe('resolveCardFeaturedLifts & computeStrengthDashboard with exerciseId', () => {
  test('resolves custom card exercises from catalog and history fallback, matching via aliases', () => {
    const catalog = [ex('incline-db', 'Incline Dumbbell Press', 'chest', 'インクラインダンベルプレス')];
    const history = [
      card('w1', '2026-12-01', [
        s('local-incline', 'Incline Dumbbell Press', 'chest', 1, 8, 30),
        s('cable-fly', 'Cable Fly', 'chest', 2, 12, 20),
      ]),
    ];

    const customCard = {
      id: 'chest-day',
      title: 'Chest',
      exerciseIds: ['local-incline', 'cable-fly'],
    };

    const lifts = resolveCardFeaturedLifts(customCard, catalog, history, { 'local-incline': 'incline-db' });
    expect(lifts).toHaveLength(2);
    expect(lifts[0]).toMatchObject({
      key: 'incline-db',
      exerciseId: 'incline-db',
      name: 'Incline Dumbbell Press',
      nameJa: 'インクラインダンベルプレス',
      category: 'chest',
    });
    expect(lifts[1]).toMatchObject({
      key: 'cable-fly',
      exerciseId: 'cable-fly',
      name: 'Cable Fly',
      category: 'chest',
    });

    const summary = computeStrengthDashboard(history, {
      aliases: { 'local-incline': 'incline-db' },
      bodyWeightKg: 75,
      featuredLifts: lifts,
    });

    expect(summary.totalMaxWeightKg).toBe(50);
    expect(summary.lifts[0].maxWeightKg).toBe(30);
    expect(summary.lifts[1].maxWeightKg).toBe(20);
  });

  test('returns DEFAULT_FEATURED_LIFTS for DEFAULT_BIG3_CARD', () => {
    const lifts = resolveCardFeaturedLifts(DEFAULT_BIG3_CARD, [], []);
    expect(lifts.map((l) => l.key)).toEqual(['bench', 'squat', 'deadlift']);
  });
});

describe('formatStrengthShareSummary for custom cards', () => {
  test('uses custom cardTitle and omits DOTS when includeDots is false', () => {
    const history = [card('w1', '2026-12-01', [s('dip', 'Dip', 'chest', 1, 10, 20)])];
    const lifts = resolveCardFeaturedLifts({ id: 'push', title: 'Push', exerciseIds: ['dip'] }, [], history);
    const summary = computeStrengthDashboard(history, { bodyWeightKg: 75, featuredLifts: lifts });

    const en = formatStrengthShareSummary(summary, {
      unit: 'kg',
      language: 'en-US',
      mode: 'max',
      cardTitle: 'Push',
      includeDots: false,
    });
    expect(en).toContain('Push Total (Max Weight): 20 kg');
    expect(en).not.toContain('DOTS');

    const ja = formatStrengthShareSummary(summary, {
      unit: 'kg',
      language: 'ja-JP',
      mode: 'est1rm',
      cardTitle: 'Push',
      includeDots: false,
    });
    expect(ja).toContain('Push合計 (推定1RM):');
    expect(ja).not.toContain('DOTS');
  });
});
