import { buildUpdatedSets, toEditableSets } from '@/domain/edit-sets';
import { WORKOUT_LIMITS } from '@/domain/limits';

test('toEditableSets sorts by position and formats reps/kg as strings', () => {
  const editable = toEditableSets([
    { exercise_id: 'ex2', exercise: 'Squat', category: 'legs', position: 2, reps: 5, weight_kg: 100 },
    { exercise_id: 'ex1', exercise: 'Bench press', exercise_ja: 'ベンチプレス', category: 'chest', position: 1, reps: 10, weight_kg: 62.5 },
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
    buildUpdatedSets([{ exercise_id: 'ex1', exercise: 'Bench press', exercise_ja: 'ベンチプレス', reps: '0', kg: '60' }], 'ja-JP'),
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
