import { evaluateExerciseProgression } from '@/domain/coaching';
import type { CardSet, WorkoutCard } from '@/infra/api-client';

const DAY_MS = 24 * 60 * 60 * 1000;

function makeSet(exerciseId: string, weightKg: number, reps: number, position = 1): CardSet {
  return {
    exercise_id: exerciseId,
    exercise: 'Bench Press',
    category: 'chest',
    position,
    weight_kg: weightKg,
    reps,
  };
}

function makeCard(
  id: string,
  daysAgo: number,
  sets: CardSet[],
  anchorMs = Date.UTC(2026, 11, 30, 12, 0, 0),
): WorkoutCard {
  const startedMs = anchorMs - daysAgo * DAY_MS;
  const iso = new Date(startedMs).toISOString();
  return {
    id,
    date: iso.slice(0, 10),
    started_at: iso,
    finished_at: iso,
    sets,
    voice_notes: [],
  };
}

const ANCHOR = Date.UTC(2026, 11, 30, 12, 0, 0);

describe('evaluateExerciseProgression', () => {
  test('returns ready_to_bump when hitting top of rep range cleanly (kg)', () => {
    const cards = [
      makeCard('w1', 14, [makeSet('bench', 80, 10, 1), makeSet('bench', 80, 10, 2)], ANCHOR),
      makeCard('w2', 7, [makeSet('bench', 80, 11, 1), makeSet('bench', 80, 11, 2)], ANCHOR),
      makeCard('w3', 1, [makeSet('bench', 80, 12, 1), makeSet('bench', 80, 12, 2)], ANCHOR),
    ];

    const result = evaluateExerciseProgression(cards, 'bench', { unit: 'kg', nowMs: ANCHOR });
    expect(result).not.toBeNull();
    expect(result?.status).toBe('ready_to_bump');
    expect(result?.workingWeightKg).toBe(80);
    expect(result?.suggestedWeightDisplay).toBe(82.5);
    expect(result?.suggestedWeightKg).toBe(82.5);
    expect(result?.suggestedReps).toBe(8);
    expect(result?.repsToBeat).toBe(0);
    expect(result?.easeWeightKg).toBeNull();
    expect(result?.recentSessions.map((s) => s.topReps)).toEqual([10, 11, 12]);
  });

  test('uses +5 lb increments when unit is lb', () => {
    // 80 kg ~= 176.4 lb; bump +5 lb -> 181.4 lb
    const cards = [
      makeCard('w1', 14, [makeSet('bench', 80, 11)], ANCHOR),
      makeCard('w2', 7, [makeSet('bench', 80, 11)], ANCHOR),
      makeCard('w3', 1, [makeSet('bench', 80, 12)], ANCHOR),
    ];

    const result = evaluateExerciseProgression(cards, 'bench', { unit: 'lb', nowMs: ANCHOR });
    expect(result?.status).toBe('ready_to_bump');
    expect(result?.unit).toBe('lb');
    expect(result?.suggestedWeightDisplay).toBe(181.4);
    expect(result?.suggestedReps).toBe(8);
  });

  test('returns keep_building with exact rep to beat inside range', () => {
    const cards = [
      makeCard('w1', 14, [makeSet('squat', 100, 8)], ANCHOR),
      makeCard('w2', 7, [makeSet('squat', 100, 9)], ANCHOR),
      makeCard('w3', 1, [makeSet('squat', 100, 10)], ANCHOR),
    ];

    const result = evaluateExerciseProgression(cards, 'squat', { unit: 'kg', nowMs: ANCHOR });
    expect(result?.status).toBe('keep_building');
    expect(result?.suggestedWeightKg).toBe(100);
    expect(result?.suggestedWeightDisplay).toBe(100);
    expect(result?.suggestedReps).toBe(11);
    expect(result?.repsToBeat).toBe(1);
    expect(result?.easeWeightKg).toBeNull();
    expect(result?.recentSessions.map((s) => s.topReps)).toEqual([8, 9, 10]);
  });

  test('returns hold_or_ease when stalled across 3 consecutive sessions', () => {
    const cards = [
      makeCard('w1', 14, [makeSet('ohp', 50, 9)], ANCHOR),
      makeCard('w2', 7, [makeSet('ohp', 50, 9)], ANCHOR),
      makeCard('w3', 1, [makeSet('ohp', 50, 9)], ANCHOR),
    ];

    const result = evaluateExerciseProgression(cards, 'ohp', { unit: 'kg', nowMs: ANCHOR });
    expect(result?.status).toBe('hold_or_ease');
    expect(result?.suggestedWeightKg).toBe(50);
    expect(result?.suggestedReps).toBe(9);
    expect(result?.repsToBeat).toBe(0);
    expect(result?.easeWeightDisplay).toBe(45);
    expect(result?.easeWeightKg).toBe(45);
  });

  test('returns hold_or_ease on a sharp rep dip of 2 or more reps', () => {
    const cards = [
      makeCard('w1', 14, [makeSet('row', 70, 9)], ANCHOR),
      makeCard('w2', 7, [makeSet('row', 70, 11)], ANCHOR),
      makeCard('w3', 1, [makeSet('row', 70, 9)], ANCHOR),
    ];

    const result = evaluateExerciseProgression(cards, 'row', { unit: 'kg', nowMs: ANCHOR });
    expect(result?.status).toBe('hold_or_ease');
    expect(result?.easeWeightDisplay).toBe(62.5);
  });

  test('returns null on cold-start or fewer than 3 matching working-weight sessions', () => {
    expect(evaluateExerciseProgression([], 'bench', { nowMs: ANCHOR })).toBeNull();

    const twoSessions = [
      makeCard('w1', 7, [makeSet('bench', 80, 10)], ANCHOR),
      makeCard('w2', 1, [makeSet('bench', 80, 11)], ANCHOR),
    ];
    expect(evaluateExerciseProgression(twoSessions, 'bench', { nowMs: ANCHOR })).toBeNull();
  });

  test('ignores warmup sets, back-off sets, and invalid outliers', () => {
    const cards = [
      makeCard(
        'w1',
        14,
        [
          makeSet('bench', 40, 15, 1), // warmup (<75%)
          makeSet('bench', 80, 10, 2),
          makeSet('bench', 80, 10, 3),
          makeSet('bench', 60, 15, 4), // back-off
          makeSet('bench', 0, 12, 5), // invalid weight
        ],
        ANCHOR,
      ),
      makeCard(
        'w2',
        7,
        [
          makeSet('bench', 50, 12, 1), // warmup
          makeSet('bench', 80, 11, 2),
          makeSet('bench', 80, 11, 3),
          makeSet('bench', 80, 0, 4), // invalid reps
        ],
        ANCHOR,
      ),
      makeCard(
        'w3',
        1,
        [
          makeSet('bench', 45, 12, 1), // warmup
          makeSet('bench', 80, 12, 2),
          makeSet('bench', 80, 12, 3),
          makeSet('bench', 80, 250, 4), // outlier reps
        ],
        ANCHOR,
      ),
    ];

    const result = evaluateExerciseProgression(cards, 'bench', { unit: 'kg', nowMs: ANCHOR });
    expect(result?.status).toBe('ready_to_bump');
    expect(result?.recentSessions.map((s) => s.workingSetCount)).toEqual([2, 2, 2]);
    expect(result?.recentSessions.map((s) => s.topReps)).toEqual([10, 11, 12]);
  });

  test('ignores sessions older than the lookback window and groups slight kg/lb rounding differences', () => {
    const cards = [
      makeCard('old', 70, [makeSet('bench', 80, 12)], ANCHOR), // older than 8 weeks (56 days)
      makeCard('w1', 21, [makeSet('bench', 79.4, 9)], ANCHOR), // ~175 lb converted to kg
      makeCard('w2', 10, [makeSet('bench', 80.0, 10)], ANCHOR),
      makeCard('w3', 2, [makeSet('bench', 80.0, 11)], ANCHOR),
    ];

    const result = evaluateExerciseProgression(cards, 'bench', { unit: 'kg', lookbackWeeks: 8, nowMs: ANCHOR });
    expect(result?.status).toBe('keep_building');
    expect(result?.recentSessions.map((s) => s.workoutId)).toEqual(['w1', 'w2', 'w3']);
    expect(result?.suggestedReps).toBe(12);
  });

  test('supports custom rep ranges and exercise aliases', () => {
    const cards = [
      makeCard('w1', 14, [makeSet('bb-squat', 120, 4)], ANCHOR),
      makeCard('w2', 7, [makeSet('squat', 120, 5)], ANCHOR),
      makeCard('w3', 1, [makeSet('squat', 120, 5)], ANCHOR),
    ];

    const result = evaluateExerciseProgression(cards, 'squat', {
      targetMinReps: 3,
      targetMaxReps: 5,
      aliases: { 'bb-squat': 'squat' },
      nowMs: ANCHOR,
    });
    expect(result?.status).toBe('ready_to_bump');
    expect(result?.suggestedReps).toBe(3);
    expect(result?.suggestedWeightDisplay).toBe(122.5);
  });
});
