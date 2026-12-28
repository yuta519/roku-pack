import {
  buildRepeatTemplate,
  consumePendingRepeatWorkout,
  setPendingRepeatWorkout,
} from '@/features/log/repeat-workout';
import type { Exercise, WorkoutCard } from '@/infra/api-client';

const SAMPLE_CATALOG: Exercise[] = [
  { id: 'bench', name: 'Bench Press', name_ja: 'ベンチプレス', category: 'chest' },
  { id: 'squat', name: 'Squat', name_ja: 'スクワット', category: 'legs' },
];

const SAMPLE_CARD: WorkoutCard = {
  id: 'w-1',
  date: '2026-12-20',
  started_at: '2026-12-20T10:00:00.000Z',
  finished_at: '2026-12-20T10:45:00.000Z',
  voice_notes: [],
  sets: [
    {
      exercise_id: 'bench',
      exercise: 'Old Bench Name',
      exercise_ja: '',
      category: 'chest',
      position: 1,
      reps: 10,
      weight_kg: 60,
    },
    {
      exercise_id: 'squat',
      exercise: 'Squat',
      exercise_ja: 'スクワット',
      category: 'legs',
      position: 2,
      reps: 5,
      weight_kg: 100,
    },
    {
      exercise_id: 'bench',
      exercise: 'Old Bench Name',
      exercise_ja: '',
      category: 'chest',
      position: 3,
      reps: 8,
      weight_kg: 65,
    },
    {
      exercise_id: 'pullup',
      exercise: 'Pull-up',
      exercise_ja: '懸垂',
      category: 'back',
      position: 4,
      reps: 12,
      weight_kg: 0,
    },
  ],
};

describe('repeat-workout helper (#32)', () => {
  beforeEach(() => {
    consumePendingRepeatWorkout();
  });

  test('groups sets by exercise in original appearance order and resolves from catalog', () => {
    const result = buildRepeatTemplate(SAMPLE_CARD, SAMPLE_CATALOG, 'kg');
    expect(result).toHaveLength(3);

    expect(result[0].exercise).toEqual(SAMPLE_CATALOG[0]);
    expect(result[0].category).toBe('chest');
    expect(result[0].sets).toEqual([
      { kg: '60', reps: '10' },
      { kg: '65', reps: '8' },
    ]);

    expect(result[1].exercise).toEqual(SAMPLE_CATALOG[1]);
    expect(result[1].category).toBe('legs');
    expect(result[1].sets).toEqual([{ kg: '100', reps: '5' }]);

    expect(result[2].exercise).toEqual({
      id: 'pullup',
      name: 'Pull-up',
      name_ja: '懸垂',
      category: 'back',
    });
    expect(result[2].category).toBe('back');
    expect(result[2].sets).toEqual([{ kg: '', reps: '12' }]);
  });

  test('converts weights to lb when weightUnit is lb and leaves zero weight empty', () => {
    const result = buildRepeatTemplate(SAMPLE_CARD, SAMPLE_CATALOG, 'lb');
    expect(result[0].sets[0].kg).not.toBe('60');
    expect(Number(result[0].sets[0].kg)).toBeCloseTo(132.3, 1);
    expect(result[2].sets[0]).toEqual({ kg: '', reps: '12' });
  });

  test('returns empty array when workout has no sets', () => {
    const emptyCard: WorkoutCard = { ...SAMPLE_CARD, sets: [] };
    expect(buildRepeatTemplate(emptyCard, SAMPLE_CATALOG, 'kg')).toEqual([]);
  });

  test('falls back with undefined name_ja when missing from catalog and empty string', () => {
    const card: WorkoutCard = {
      ...SAMPLE_CARD,
      sets: [
        {
          exercise_id: 'custom-1',
          exercise: 'Custom Move',
          exercise_ja: '',
          category: 'other',
          position: 1,
          reps: 15,
          weight_kg: 10,
        },
      ],
    };
    const result = buildRepeatTemplate(card, [], 'kg');
    expect(result).toHaveLength(1);
    expect(result[0].exercise).toEqual({
      id: 'custom-1',
      name: 'Custom Move',
      name_ja: undefined,
      category: 'other',
    });
  });

  test('pending repeat workout handoff is one-shot', () => {
    expect(consumePendingRepeatWorkout()).toBeNull();

    setPendingRepeatWorkout(SAMPLE_CARD);
    expect(consumePendingRepeatWorkout()).toBe(SAMPLE_CARD);
    expect(consumePendingRepeatWorkout()).toBeNull();
  });

  test('setting a new pending repeat workout overwrites the previous one', () => {
    const secondCard: WorkoutCard = { ...SAMPLE_CARD, id: 'w-2' };
    setPendingRepeatWorkout(SAMPLE_CARD);
    setPendingRepeatWorkout(secondCard);
    expect(consumePendingRepeatWorkout()).toBe(secondCard);
    expect(consumePendingRepeatWorkout()).toBeNull();
  });
});
