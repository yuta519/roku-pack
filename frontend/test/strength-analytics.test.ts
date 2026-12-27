import {
  classifyDotsTier,
  classifyLiftBwRatio,
  computeDotsScore,
  computeStrengthDashboard,
  computeTrainingOverview,
  type FeaturedLiftSpec,
  formatStrengthShareSummary,
} from '@/domain/strength-analytics';
import type { CardSet, WorkoutCard } from '@/infra/api-client';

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

const card = (id: string, date: string, sets: CardSet[], startedAt?: string): WorkoutCard => ({
  id,
  date,
  started_at: startedAt ?? `${date}T18:00:00-05:00`,
  finished_at: `${date}T19:00:00-05:00`,
  sets,
  voice_notes: [],
});

describe('computeDotsScore', () => {
  test('computes standard DOTS score for 75kg lifter with 347.4kg total', () => {
    const score = computeDotsScore(347.4, 75);
    expect(score).not.toBeNull();
    // Standard DOTS coefficient at 75kg is ~0.713, so 347.4 * 0.713 ≈ 247.7
    expect(score!).toBeGreaterThan(245);
    expect(score!).toBeLessThan(252);
  });

  test('clamps body weight to [40, 210]', () => {
    expect(computeDotsScore(300, 30)).toBe(computeDotsScore(300, 40));
    expect(computeDotsScore(500, 250)).toBe(computeDotsScore(500, 210));
  });

  test('returns null for missing or non-positive inputs', () => {
    expect(computeDotsScore(0, 75)).toBeNull();
    expect(computeDotsScore(300, null)).toBeNull();
    expect(computeDotsScore(300, 0)).toBeNull();
    expect(computeDotsScore(-100, 75)).toBeNull();
  });
});

describe('tier classifiers', () => {
  test('classifyDotsTier covers all boundaries', () => {
    expect(classifyDotsTier(null)).toBeNull();
    expect(classifyDotsTier(0)).toBeNull();
    expect(classifyDotsTier(199.9)).toBe('beginner');
    expect(classifyDotsTier(200)).toBe('novice');
    expect(classifyDotsTier(274.9)).toBe('novice');
    expect(classifyDotsTier(275)).toBe('intermediate');
    expect(classifyDotsTier(350)).toBe('advanced');
    expect(classifyDotsTier(425)).toBe('elite');
  });

  test('classifyLiftBwRatio covers default and custom thresholds', () => {
    expect(classifyLiftBwRatio(null)).toBeNull();
    expect(classifyLiftBwRatio(0.49)).toBe('beginner');
    expect(classifyLiftBwRatio(0.5)).toBe('novice');
    expect(classifyLiftBwRatio(0.85)).toBe('intermediate');
    expect(classifyLiftBwRatio(1.2)).toBe('advanced');
    expect(classifyLiftBwRatio(1.5)).toBe('elite');

    expect(classifyLiftBwRatio(1.1, [0.75, 1.0, 1.25, 1.5])).toBe('intermediate');
  });
});

describe('computeStrengthDashboard', () => {
  test('computes BIG3 totals, DOTS score, aliases, and cumulative growth', () => {
    const cards = [
      card('w1', '2026-12-01', [
        s('local-bench', 'Bench Press', 'chest', 1, 5, 80),
        s('squat', 'Back Squat', 'legs', 2, 5, 100),
      ]),
      card('w2', '2026-12-08', [
        s('bench', 'Bench Press', 'chest', 1, 1, 100),
        s('deadlift', 'Deadlift', 'back', 2, 5, 140),
      ]),
    ];

    const summary = computeStrengthDashboard(cards, {
      aliases: { 'local-bench': 'bench' },
      bodyWeightKg: 75,
    });

    expect(summary.lifts.map((l) => l.spec.key)).toEqual(['bench', 'squat', 'deadlift']);
    expect(summary.lifts[0]).toMatchObject({
      exerciseId: 'bench',
      maxWeightKg: 100,
      sessionCount: 2,
    });
    expect(summary.lifts[1]).toMatchObject({
      exerciseId: 'squat',
      maxWeightKg: 100,
      sessionCount: 1,
    });
    expect(summary.lifts[2]).toMatchObject({
      exerciseId: 'deadlift',
      maxWeightKg: 140,
      sessionCount: 1,
    });

    expect(summary.totalMaxWeightKg).toBe(340);
    expect(summary.totalEst1rmKg).toBeCloseTo(100 + 100 * (1 + 5 / 30) + 140 * (1 + 5 / 30), 0);
    expect(summary.dotsScore).not.toBeNull();
    expect(summary.overallTier).not.toBeNull();
    expect(summary.totalBwRatio).toBe(Math.round((summary.totalEst1rmKg / 75) * 100) / 100);
    expect(summary.lifts[0].bwRatio).toBe(Math.round((summary.lifts[0].bestEst1rmKg / 75) * 100) / 100);

    expect(summary.growth).toEqual([
      { date: '2026-12-01', totalMaxWeightKg: 180, totalEst1rmKg: 210 },
      { date: '2026-12-08', totalMaxWeightKg: 340, totalEst1rmKg: 380 },
    ]);
  });

  test('supports configurable custom featuredLifts and missing lifts', () => {
    const custom: FeaturedLiftSpec[] = [
      {
        key: 'ohp',
        name: 'Overhead Press',
        nameJa: 'オーバーヘッドプレス',
        category: 'shoulders',
        matchNames: ['overhead press'],
      },
    ];
    const cards = [card('w1', '2026-12-01', [s('ohp', 'Overhead Press', 'shoulders', 1, 5, 60)])];

    const summary = computeStrengthDashboard(cards, { featuredLifts: custom });
    expect(summary.lifts).toHaveLength(1);
    expect(summary.lifts[0].maxWeightKg).toBe(60);
    expect(summary.dotsScore).toBeNull();
    expect(summary.overallTier).toBeNull();
  });
});

describe('computeTrainingOverview', () => {
  test('filters 30d vs all-time and computes category shares', () => {
    const nowMs = Date.parse('2026-12-26T12:00:00-05:00');
    const old = card('old', '2026-10-01', [s('squat', 'Squat', 'legs', 1, 5, 100)]);
    const recent1 = card('r1', '2026-12-10', [
      s('bench', 'Bench Press', 'chest', 1, 10, 60),
      s('bench', 'Bench Press', 'chest', 2, 10, 60),
    ]);
    const recent2 = card('r2', '2026-12-20', [s('row', 'Barbell Row', 'back', 1, 8, 50)]);

    const overview30d = computeTrainingOverview([old, recent1, recent2], { range: '30d', nowMs });
    expect(overview30d.workoutCount).toBe(2);
    expect(overview30d.totalSets).toBe(3);
    expect(overview30d.totalVolumeKg).toBe(60 * 20 + 50 * 8);
    expect(overview30d.activeWeeks).toBe(2);
    expect(overview30d.categories[0]).toMatchObject({ category: 'chest', sets: 2 });
    expect(overview30d.categories[0].share).toBeCloseTo(2 / 3, 5);

    const overviewAll = computeTrainingOverview([old, recent1, recent2], { range: 'all', nowMs });
    expect(overviewAll.workoutCount).toBe(3);
    expect(overviewAll.totalSets).toBe(4);
  });

  test('handles empty input', () => {
    expect(computeTrainingOverview([], { range: 'all' })).toEqual({
      workoutCount: 0,
      totalSets: 0,
      totalVolumeKg: 0,
      activeWeeks: 0,
      categories: [],
    });
  });
});

describe('formatStrengthShareSummary', () => {
  test('formats EN and JA summaries in kg and lb', () => {
    const cards = [card('w1', '2026-12-20', [s('bench', 'Bench Press', 'chest', 1, 1, 100)])];
    const summary = computeStrengthDashboard(cards, { bodyWeightKg: 75 });

    const en = formatStrengthShareSummary(summary, { unit: 'kg', language: 'en-US', mode: 'max' });
    expect(en).toContain('BIG3 Total (Max Weight): 100 kg');
    expect(en).toContain('Bench Press: 100 kg');

    const ja = formatStrengthShareSummary(summary, { unit: 'lb', language: 'ja-JP', mode: 'est1rm' });
    expect(ja).toContain('BIG3合計 (推定1RM):');
    expect(ja).toContain('lb');
    expect(ja).toContain('ベンチプレス:');
  });
});
