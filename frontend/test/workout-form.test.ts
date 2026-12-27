import {
  addSet,
  applyLastTime,
  emptyExercise,
  type FormExercise,
  formHasDraft,
  hasTypedSets,
  isUndoActive,
  readForm,
  UNDO_MS,
  undoAfterChange,
  undoLastTime,
  withLastSets,
} from '@/features/log/workout-form';
import type { Exercise } from '@/infra/api-client';

let nextTestId = 1000;
const BENCH: Exercise = { id: 'bench-id', category: 'chest', name: 'Bench press' };
const named = (name: string): Exercise => ({ id: `${name}-id`, category: 'other', name });
const exercise = (picked: string | Exercise | null, ...sets: [string, string][]): FormExercise => {
  const chosen = typeof picked === 'string' ? (picked === 'Bench press' ? BENCH : named(picked)) : picked;
  return {
    id: nextTestId++,
    category: chosen?.category ?? null,
    exercise: chosen,
    sets: sets.map(([reps, kg]) => ({ reps, kg })),
  };
};
// Compare without the card id.
const withoutId = ({ id: _, ...rest }: FormExercise) => rest;
const newSet = (e: Exercise, reps: number, weight_kg: number) => ({
  exercise_id: e.id,
  exercise: e.name,
  category: e.category,
  reps,
  weight_kg,
});

test('a new card has no exercise picked, one empty set, and its own id', () => {
  expect(withoutId(emptyExercise())).toEqual({ category: null, exercise: null, sets: [{ reps: '', kg: '' }] });
  expect(emptyExercise().id).not.toBe(emptyExercise().id);
});

test('+ Set copies the previous set', () => {
  expect(withoutId(addSet(exercise('Bench press', ['10', '60'])))).toEqual(
    withoutId(exercise('Bench press', ['10', '60'], ['10', '60'])),
  );
});

test('gives the sets in card order, with the picked exercise', () => {
  const squat = named('Squat');
  const result = readForm([exercise(BENCH, ['10', '60'], ['8', '60']), exercise(squat, ['5', '102.5'])]);

  expect(result).toEqual({ ok: true, sets: [newSet(BENCH, 10, 60), newSet(BENCH, 8, 60), newSet(squat, 5, 102.5)] });
});

test('empty kg means bodyweight (0); a comma works as the decimal mark', () => {
  const result = readForm([exercise('Pull-up', ['12', '']), exercise('Dip', ['8', '2,5'])]);

  expect(result.ok && result.sets.map((s) => s.weight_kg)).toEqual([0, 2.5]);
});

test('skips empty sets and empty cards', () => {
  const result = readForm([exercise('Row', ['10', '40'], ['', '']), emptyExercise()]);

  expect(result.ok && result.sets).toHaveLength(1);
});

test.each([
  [[emptyExercise()], 'Pick an exercise and add at least one set with reps.'],
  [[exercise('Squat', ['5', '100']), exercise(null, ['10', '60'])], 'Exercise 2: pick an exercise.'],
  [[exercise('Bench press', ['', ''])], 'Bench press: add at least one set with reps.'],
  [[exercise('Bench press', ['', '60'])], 'Bench press, set 1: reps must be a whole number from 1 to 1000.'],
  [[exercise('Bench press', ['0', '60'])], 'Bench press, set 1: reps must be a whole number from 1 to 1000.'],
  [[exercise('Bench press', ['8.5', '60'])], 'Bench press, set 1: reps must be a whole number from 1 to 1000.'],
  [[exercise('Bench press', ['1001', '60'])], 'Bench press, set 1: reps must be a whole number from 1 to 1000.'],
  [
    [exercise('Bench press', ['9'.repeat(400), '60'])],
    'Bench press, set 1: reps must be a whole number from 1 to 1000.',
  ],
  [[exercise('Bench press', ['8', '-5'])], 'Bench press, set 1: weight must be from 0 to 1000 kg.'],
  [[exercise('Bench press', ['8', 'heavy'])], 'Bench press, set 1: weight must be from 0 to 1000 kg.'],
  [[exercise('Bench press', ['8', '1000.5'])], 'Bench press, set 1: weight must be from 0 to 1000 kg.'],
  [[exercise('Bench press', ['8', '9'.repeat(400)])], 'Bench press, set 1: weight must be from 0 to 1000 kg.'],
  [[exercise('Bench press', ['8', '.'])], 'Bench press, set 1: weight must be from 0 to 1000 kg.'],
  // The set number is the one shown on the card, blank sets included.
  [
    [exercise('Bench press', ['10', '60'], ['', ''], ['8', '2000'])],
    'Bench press, set 3: weight must be from 0 to 1000 kg.',
  ],
  [[exercise(null, ['', '']), exercise(null, ['8', '20'])], 'Exercise 2: pick an exercise.'],
])('rejects %j with a message', (exercises, error) => {
  expect(readForm(exercises)).toEqual({ ok: false, error });
});

test('accepts .5 and 5. style kg, and 1000 × 1000', () => {
  const result = readForm([exercise(BENCH, ['010', '.5'], ['12', '5.'], ['1000', '1000'])]);

  expect(result).toEqual({ ok: true, sets: [newSet(BENCH, 10, 0.5), newSet(BENCH, 12, 5), newSet(BENCH, 1000, 1000)] });
});

test('converts lb input to kg rounded to 1 decimal on save and converts last sets to lb', () => {
  const result = readForm([exercise(BENCH, ['8', '135']), exercise('Pull-up', ['10', ''])], 'en-US', 'lb');
  expect(result).toEqual({
    ok: true,
    sets: [
      newSet(BENCH, 8, 61.2),
      { exercise_id: 'Pull-up-id', exercise: 'Pull-up', category: 'other', reps: 10, weight_kg: 0 },
    ],
  });

  expect(readForm([exercise(BENCH, ['8', '2205'])], 'en-US', 'lb')).toEqual({
    ok: false,
    error: 'Bench press, set 1: weight must be from 0 to 2204 lb.',
  });

  const filled = withLastSets(exercise(BENCH, ['', '']), [{ reps: 5, weight_kg: 61.2 }], 'lb');
  expect(filled.sets).toEqual([{ reps: '5', kg: '134.9' }]);
});

test("Use replaces the card's sets with last time's sets, keeping the exercise", () => {
  const card = exercise('Bench press', ['5', '40']);

  const result = withLastSets(card, [
    { reps: 10, weight_kg: 60 },
    { reps: 8, weight_kg: 62.5 },
  ]);
  expect(withoutId(result)).toEqual(withoutId(exercise('Bench press', ['10', '60'], ['8', '62.5'])));
  expect(result.id).toBe(card.id);
});

test('a card has typed sets once any reps or kg is filled in', () => {
  expect(hasTypedSets(exercise('Bench press', ['', '']))).toBe(false);
  expect(hasTypedSets(exercise('Bench press', ['', ''], ['8', '']))).toBe(true);
  expect(hasTypedSets(exercise('Bench press', ['', ' 60 ']))).toBe(true);
});

describe('Use and Undo', () => {
  const last = [
    { reps: 10, weight_kg: 60 },
    { reps: 8, weight_kg: 62.5 },
  ];

  test('Use on a card with typed sets replaces them and offers Undo for 6 s', () => {
    const typed = exercise('Bench press', ['12', '40']);
    const other = exercise('Squat', ['5', '100']);

    const { exercises, undo } = applyLastTime([other, typed], typed.id, last, 1000);

    expect(exercises[1].sets).toEqual([
      { reps: '10', kg: '60' },
      { reps: '8', kg: '62.5' },
    ]);
    expect(exercises[0]).toBe(other);
    expect(undo).toEqual({ cardId: typed.id, sets: typed.sets, expiresAt: 1000 + UNDO_MS });
    expect(UNDO_MS).toBe(6000);
  });

  test('Use on an empty card replaces without offering Undo', () => {
    const empty = exercise('Bench press', ['', '']);

    expect(applyLastTime([empty], empty.id, last, 0).undo).toBeNull();
  });

  test('Undo restores only that card, found by id even after cards move', () => {
    const typed = exercise('Bench press', ['12', '40']);
    const first = exercise('Row', ['10', '40']);
    const { exercises, undo } = applyLastTime([first, typed], typed.id, last, 0);
    // The first card is removed: the Use card is now at index 0.
    const moved = exercises.slice(1);

    const restored = undoLastTime(moved, undo, 100);

    expect(restored).toHaveLength(1);
    expect(restored[0]).toEqual({ ...moved[0], sets: typed.sets });
  });

  test('Undo is active until 6 s have passed (fake clock)', () => {
    const typed = exercise('Bench press', ['12', '40']);
    const { exercises, undo } = applyLastTime([typed], typed.id, last, 1000);

    expect(isUndoActive(undo, 1000 + UNDO_MS - 1)).toBe(true);
    expect(isUndoActive(undo, 1000 + UNDO_MS)).toBe(false);
    expect(undoLastTime(exercises, undo, 1000 + UNDO_MS)).toBe(exercises);
    expect(isUndoActive(null, 0)).toBe(false);
  });

  test('Undo is cleared when its card is removed or its sets are edited, and kept for other edits', () => {
    const typed = exercise('Bench press', ['12', '40']);
    const other = exercise('Squat', ['5', '100']);
    const { exercises, undo } = applyLastTime([typed, other], typed.id, last, 0);

    expect(undoAfterChange(undo, exercises, [exercises[1]])).toBeNull();
    const editedSets = [{ ...exercises[0], sets: [{ reps: '9', kg: '60' }, exercises[0].sets[1]] }, exercises[1]];
    expect(undoAfterChange(undo, exercises, editedSets)).toBeNull();

    const repicked = [{ ...exercises[0], exercise: { ...BENCH } }, exercises[1]];
    expect(undoAfterChange(undo, exercises, repicked)).toBe(undo);
    const otherEdited = [exercises[0], { ...exercises[1], exercise: named('Front squat') }];
    expect(undoAfterChange(undo, exercises, otherEdited)).toBe(undo);
  });
});

test('the form has an unsaved draft only when a set has numbers, not for a picked exercise alone', () => {
  expect(formHasDraft([emptyExercise()])).toBe(false);
  expect(formHasDraft([exercise('Bench press', ['', ''])])).toBe(false);
  expect(formHasDraft([exercise('Bench press', ['', '']), exercise(null, ['8', ''])])).toBe(true);
  expect(formHasDraft([exercise('Bench press', ['', '60'])])).toBe(true);
});
