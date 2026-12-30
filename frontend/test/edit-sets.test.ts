import {
  appendExerciseSet,
  buildUpdatedSets,
  duplicateSetAt,
  removeSetAt,
  replaceSetExerciseAt,
  toEditableSets,
} from '@/domain/edit-sets';
import { WORKOUT_LIMITS } from '@/domain/limits';

test('toEditableSets sorts by position and formats reps/kg as strings', () => {
  const editable = toEditableSets([
    { exercise_id: 'ex2', exercise: 'Squat', category: 'legs', position: 2, reps: 5, weight_kg: 100 },
    {
      exercise_id: 'ex1',
      exercise: 'Bench press',
      exercise_ja: 'ベンチプレス',
      category: 'chest',
      position: 1,
      reps: 10,
      weight_kg: 62.5,
    },
  ]);

  expect(editable).toEqual([
    { exercise_id: 'ex1', exercise: 'Bench press', exercise_ja: 'ベンチプレス', reps: '10', kg: '62.5' },
    { exercise_id: 'ex2', exercise: 'Squat', exercise_ja: undefined, reps: '5', kg: '100' },
  ]);
});

test('buildUpdatedSets parses valid reps and kg (including comma decimals and blank bodyweight)', () => {
  const res = buildUpdatedSets([
    { exercise_id: 'ex1', exercise: 'Bench press', reps: '8', kg: '62,5' },
    { exercise_id: 'ex2', exercise: 'Pull up', reps: '12', kg: '' },
  ]);

  expect(res).toEqual({
    ok: true,
    sets: [
      { exercise_id: 'ex1', position: 1, reps: 8, weight_kg: 62.5 },
      { exercise_id: 'ex2', position: 2, reps: 12, weight_kg: 0 },
    ],
  });
});

test('buildUpdatedSets rejects invalid reps or weight with localized exercise label', () => {
  expect(
    buildUpdatedSets(
      [{ exercise_id: 'ex1', exercise: 'Bench press', exercise_ja: 'ベンチプレス', reps: '0', kg: '60' }],
      'ja-JP',
    ),
  ).toEqual({
    ok: false,
    error: `ベンチプレス set 1: reps must be 1–${WORKOUT_LIMITS.reps}.`,
  });

  expect(
    buildUpdatedSets([{ exercise_id: 'ex1', exercise: 'Bench press', reps: '10', kg: String(WORKOUT_LIMITS.kg + 1) }]),
  ).toEqual({
    ok: false,
    error: `Bench press set 1: weight must be 0–${WORKOUT_LIMITS.kg} kg.`,
  });
});

test('toEditableSets and buildUpdatedSets convert to and from lb when weightUnit is lb', () => {
  const editable = toEditableSets(
    [{ exercise_id: 'ex1', exercise: 'Bench press', category: 'chest', position: 1, reps: 5, weight_kg: 61.2 }],
    'lb',
  );
  expect(editable[0].kg).toBe('134.9');

  const updated = buildUpdatedSets(
    [{ exercise_id: 'ex1', exercise: 'Bench press', reps: '5', kg: '135' }],
    'en-US',
    'lb',
  );
  expect(updated).toEqual({
    ok: true,
    sets: [{ exercise_id: 'ex1', position: 1, reps: 5, weight_kg: 61.2 }],
  });
});

test('duplicateSetAt inserts a copy immediately after index without mutating input', () => {
  const original = [
    { exercise_id: 'ex1', exercise: 'Leg press', exercise_ja: 'レッグプレス', reps: '10', kg: '270' },
    { exercise_id: 'ex2', exercise: 'Squat', reps: '5', kg: '100' },
  ];

  const next = duplicateSetAt(original, 0);

  expect(next).toHaveLength(3);
  expect(next[1]).toEqual(original[0]);
  expect(next[1]).not.toBe(original[0]);
  expect(next[2]).toEqual(original[1]);
  expect(original).toHaveLength(2);
  expect(duplicateSetAt(original, -1)).toBe(original);
  expect(duplicateSetAt(original, 2)).toBe(original);
});

test('duplicateSetAt respects maxSets cap', () => {
  const full = Array.from({ length: WORKOUT_LIMITS.sets }, (_, i) => ({
    exercise_id: `ex${i}`,
    exercise: `Exercise ${i}`,
    reps: '10',
    kg: '50',
  }));

  expect(duplicateSetAt(full, 0)).toBe(full);
  expect(duplicateSetAt(full.slice(0, 2), 0, 2)).toHaveLength(2);
});

test('removeSetAt removes the set at index without mutating input', () => {
  const original = [
    { exercise_id: 'ex1', exercise: 'Bench press', reps: '10', kg: '60' },
    { exercise_id: 'ex2', exercise: 'Squat', reps: '5', kg: '100' },
    { exercise_id: 'ex3', exercise: 'Deadlift', reps: '3', kg: '140' },
  ];

  const next = removeSetAt(original, 1);

  expect(next).toEqual([original[0], original[2]]);
  expect(original).toHaveLength(3);
  expect(removeSetAt(original, -1)).toBe(original);
  expect(removeSetAt(original, 3)).toBe(original);
});

test('appendExerciseSet appends an empty set and respects maxSets cap', () => {
  const original = [{ exercise_id: 'ex1', exercise: 'Bench press', reps: '10', kg: '60' }];
  const ex = { id: 'ex2', name: 'Incline press', name_ja: 'インクラインプレス', category: 'chest' as const };

  const next = appendExerciseSet(original, ex);

  expect(next).toEqual([
    original[0],
    { exercise_id: 'ex2', exercise: 'Incline press', exercise_ja: 'インクラインプレス', reps: '', kg: '' },
  ]);
  expect(original).toHaveLength(1);
  expect(appendExerciseSet(original, ex, 1)).toBe(original);

  const full = Array.from({ length: WORKOUT_LIMITS.sets }, (_, i) => ({
    exercise_id: `ex${i}`,
    exercise: `Exercise ${i}`,
    reps: '10',
    kg: '50',
  }));
  expect(appendExerciseSet(full, ex)).toBe(full);
});

test('buildUpdatedSets re-indexes positions cleanly after add and delete', () => {
  const start = [
    { exercise_id: 'ex1', exercise: 'Leg press', reps: '10', kg: '270' },
    { exercise_id: 'ex2', exercise: 'Squat', reps: '5', kg: '100' },
  ];
  const afterDup = duplicateSetAt(start, 0);
  const afterRemove = removeSetAt(afterDup, 2);
  const afterAppend = appendExerciseSet(afterRemove, {
    id: 'ex3',
    name: 'Calf raise',
    category: 'legs',
  });
  afterAppend[2] = { ...afterAppend[2], reps: '15', kg: '40' };

  expect(buildUpdatedSets(afterAppend, 'en-US', 'kg')).toEqual({
    ok: true,
    sets: [
      { exercise_id: 'ex1', position: 1, reps: 10, weight_kg: 270 },
      { exercise_id: 'ex1', position: 2, reps: 10, weight_kg: 270 },
      { exercise_id: 'ex3', position: 3, reps: 15, weight_kg: 40 },
    ],
  });
});

test('replaceSetExerciseAt updates exercise metadata while preserving kg and reps', () => {
  const original = [
    { exercise_id: 'ex1', exercise: 'Bench press', exercise_ja: 'ベンチプレス', reps: '8', kg: '80' },
    { exercise_id: 'ex2', exercise: 'Squat', reps: '5', kg: '100' },
  ];
  const nextEx = { id: 'ex3', name: 'Incline press', name_ja: 'インクラインプレス', category: 'chest' as const };

  const updated = replaceSetExerciseAt(original, 0, nextEx);

  expect(updated[0]).toEqual({
    exercise_id: 'ex3',
    exercise: 'Incline press',
    exercise_ja: 'インクラインプレス',
    reps: '8',
    kg: '80',
  });
  expect(updated[1]).toEqual(original[1]);
  expect(original[0].exercise_id).toBe('ex1');
  expect(replaceSetExerciseAt(original, -1, nextEx)).toBe(original);
  expect(replaceSetExerciseAt(original, 5, nextEx)).toBe(original);
  expect(buildUpdatedSets(updated, 'en-US', 'kg')).toEqual({
    ok: true,
    sets: [
      { exercise_id: 'ex3', position: 1, reps: 8, weight_kg: 80 },
      { exercise_id: 'ex2', position: 2, reps: 5, weight_kg: 100 },
    ],
  });
});
