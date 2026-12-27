import { computeExerciseProgress, detectWeightPrs, estimate1rmKg, listHistoryExercises } from '@/domain/progress';
import type { CardSet, WorkoutCard } from '@/infra/api-client';

const s = (
  exercise_id: string,
  position: number,
  reps: number,
  weight_kg: number,
  extra?: Partial<CardSet>,
): CardSet => ({
  exercise_id,
  exercise: extra?.exercise ?? exercise_id,
  exercise_ja: extra?.exercise_ja,
  category: extra?.category ?? 'chest',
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

describe('estimate1rmKg', () => {
  test('uses Epley formula for reps > 1 and raw weight for reps === 1', () => {
    expect(estimate1rmKg(100, 1)).toBe(100);
    expect(estimate1rmKg(100, 5)).toBeCloseTo(100 * (1 + 5 / 30), 5);
    expect(estimate1rmKg(60, 10)).toBeCloseTo(80, 5);
  });

  test('returns 0 for bodyweight or invalid values', () => {
    expect(estimate1rmKg(0, 10)).toBe(0);
    expect(estimate1rmKg(80, 0)).toBe(0);
    expect(estimate1rmKg(Number.NaN, 5)).toBe(0);
  });
});

describe('computeExerciseProgress', () => {
  test('computes chronological sessions and all-time PRs regardless of input card order', () => {
    const w1 = card('w1', '2026-12-01', [s('bench', 1, 10, 60), s('bench', 2, 8, 60)]);
    const w2 = card('w2', '2026-12-05', [s('bench', 1, 5, 70), s('bench', 2, 5, 65)]);
    const w3 = card('w3', '2026-12-10', [s('bench', 1, 12, 60), s('bench', 2, 12, 60)]);

    // Pass out of chronological order
    const progress = computeExerciseProgress([w3, w1, w2], 'bench');
    expect(progress).not.toBeNull();
    expect(progress!.sessions.map((x) => x.workoutId)).toEqual(['w1', 'w2', 'w3']);

    expect(progress!.sessions[0]).toMatchObject({
      workoutId: 'w1',
      date: '2026-12-01',
      maxWeightKg: 60,
      sessionVolumeKg: 60 * 10 + 60 * 8,
      setCount: 2,
      isWeightPr: true,
    });
    expect(progress!.sessions[0].est1rmKg).toBeCloseTo(80, 5);

    expect(progress!.sessions[1]).toMatchObject({
      workoutId: 'w2',
      date: '2026-12-05',
      maxWeightKg: 70,
      sessionVolumeKg: 70 * 5 + 65 * 5,
      setCount: 2,
      isWeightPr: true,
    });
    expect(progress!.sessions[1].est1rmKg).toBeCloseTo(70 * (1 + 5 / 30), 5);

    expect(progress!.sessions[2]).toMatchObject({
      workoutId: 'w3',
      date: '2026-12-10',
      maxWeightKg: 60,
      sessionVolumeKg: 60 * 12 * 2,
      setCount: 2,
      isWeightPr: false,
    });
    expect(progress!.sessions[2].est1rmKg).toBeCloseTo(60 * (1 + 12 / 30), 5);

    // All-time PRs span across different sessions (w2 has maxWeight, w3 has bestEst1rm and bestVolume)
    expect(progress!.prs.maxWeightKg).toBe(70);
    expect(progress!.prs.bestEst1rmKg).toBeCloseTo(84, 5);
    expect(progress!.prs.bestSessionVolumeKg).toBe(1440);
  });

  test('resolves exercise aliases when computing progress', () => {
    const w1 = card('w1', '2026-12-01', [s('local-bench', 1, 8, 60, { exercise: 'Bench Press' })]);
    const w2 = card('w2', '2026-12-05', [s('bench', 1, 8, 65, { exercise: 'Bench Press' })]);

    const progress = computeExerciseProgress([w1, w2], 'local-bench', { 'local-bench': 'bench' });
    expect(progress).not.toBeNull();
    expect(progress!.exerciseId).toBe('bench');
    expect(progress!.sessions).toHaveLength(2);
    expect(progress!.sessions.map((x) => x.isWeightPr)).toEqual([true, true]);
  });

  test('returns null when exercise is not in history', () => {
    expect(computeExerciseProgress([card('w1', '2026-12-01', [s('squat', 1, 5, 100)])], 'bench')).toBeNull();
  });
});

describe('detectWeightPrs', () => {
  test('marks strictly greater max weights and ignores 0 kg bodyweight sets and ties', () => {
    const cards = [
      card('w1', '2026-12-01', [s('pushup', 1, 20, 0), s('bench', 2, 8, 60)]),
      card('w2', '2026-12-03', [s('pushup', 1, 25, 0), s('bench', 2, 10, 60)]), // bench tie, pushup BW
      card('w3', '2026-12-06', [s('pushup', 1, 10, 10), s('bench', 2, 5, 65)]), // pushup weighted PR, bench PR
    ];

    const prs = detectWeightPrs(cards);
    expect(prs.get('w1')).toEqual(new Set(['bench']));
    expect(prs.get('w2')).toBeUndefined();
    expect(prs.get('w3')).toEqual(new Set(['pushup', 'bench']));
  });

  test('resolves aliases for PR detection', () => {
    const cards = [
      card('w1', '2026-12-01', [s('local-squat', 1, 5, 100)]),
      card('w2', '2026-12-05', [s('squat', 1, 5, 100)]), // same weight as aliased w1 -> not a PR
      card('w3', '2026-12-08', [s('squat', 1, 5, 105)]),
    ];
    const prs = detectWeightPrs(cards, { 'local-squat': 'squat' });
    expect(prs.get('w1')).toEqual(new Set(['squat']));
    expect(prs.get('w2')).toBeUndefined();
    expect(prs.get('w3')).toEqual(new Set(['squat']));
  });
});

describe('listHistoryExercises', () => {
  test('lists canonical exercises with EN/JA display names, session counts, and best weights', () => {
    const cards = [
      card('w1', '2026-12-01', [
        s('local-bench', 1, 8, 60, { exercise: 'Bench Press', exercise_ja: 'ベンチプレス', category: 'chest' }),
        s('squat', 2, 5, 100, { exercise: 'Squat', exercise_ja: 'スクワット', category: 'legs' }),
      ]),
      card('w2', '2026-12-05', [
        s('bench', 1, 5, 70, { exercise: 'Bench Press', exercise_ja: 'ベンチプレス', category: 'chest' }),
      ]),
    ];

    const en = listHistoryExercises(cards, 'en-US', { 'local-bench': 'bench' });
    expect(en).toEqual([
      {
        exerciseId: 'bench',
        name: 'Bench Press',
        nameJa: 'ベンチプレス',
        displayName: 'Bench Press',
        category: 'chest',
        sessionCount: 2,
        bestWeightKg: 70,
        lastDate: '2026-12-05',
      },
      {
        exerciseId: 'squat',
        name: 'Squat',
        nameJa: 'スクワット',
        displayName: 'Squat',
        category: 'legs',
        sessionCount: 1,
        bestWeightKg: 100,
        lastDate: '2026-12-01',
      },
    ]);

    const ja = listHistoryExercises(cards, 'ja-JP', { 'local-bench': 'bench' });
    expect(ja.map((e) => e.displayName)).toEqual(['ベンチプレス', 'スクワット']);
  });
});
