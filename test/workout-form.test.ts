import {
  addSet,
  applyLastTime,
  emptyExercise,
  hasTypedSets,
  isUndoActive,
  readForm,
  UNDO_MS,
  undoAfterChange,
  undoLastTime,
  withLastSets,
  type FormExercise,
} from '../src/workout-form';

let nextTestId = 1000;
const exercise = (name: string, ...sets: [string, string][]): FormExercise => ({
  id: nextTestId++,
  name,
  sets: sets.map(([reps, kg]) => ({ reps, kg })),
});
// Compare without the card id.
const withoutId = ({ id: _, ...rest }: FormExercise) => rest;

test('a new card has an empty name, one empty set, and its own id', () => {
  expect(withoutId(emptyExercise())).toEqual({ name: '', sets: [{ reps: '', kg: '' }] });
  expect(emptyExercise().id).not.toBe(emptyExercise().id);
});

test('+ Set copies the previous set', () => {
  expect(withoutId(addSet(exercise('Bench press', ['10', '60'])))).toEqual(withoutId(exercise('Bench press', ['10', '60'], ['10', '60'])));
});

test('makes readable text, one exercise per line, and one set row per set numbered from 1', () => {
  const result = readForm([exercise('Bench press', ['10', '60'], ['8', '60']), exercise('Squat', ['5', '102.5'])]);

  expect(result).toEqual({
    ok: true,
    rawText: 'Bench press: 10×60kg, 8×60kg\nSquat: 5×102.5kg',
    sets: [
      { exercise: 'Bench press', set: 1, reps: 10, weight_kg: 60 },
      { exercise: 'Bench press', set: 2, reps: 8, weight_kg: 60 },
      { exercise: 'Squat', set: 1, reps: 5, weight_kg: 102.5 },
    ],
  });
});

test('empty kg means bodyweight (0); a comma works as the decimal mark', () => {
  const result = readForm([exercise('Pull-up', ['12', '']), exercise('Dip', ['8', '2,5'])]);

  expect(result.ok && result.sets.map((s) => s.weight_kg)).toEqual([0, 2.5]);
  expect(result.ok && result.rawText).toBe('Pull-up: 12×0kg\nDip: 8×2.5kg');
});

test('skips empty sets and empty cards, and trims names', () => {
  const result = readForm([exercise('  Row  ', ['10', '40'], ['', '']), emptyExercise()]);

  expect(result.ok && result.rawText).toBe('Row: 10×40kg');
  expect(result.ok && result.sets).toHaveLength(1);
});

test.each([
  [[emptyExercise()], 'Add an exercise name and at least one set with reps.'],
  [[exercise('Squat', ['5', '100']), exercise('', ['10', '60'])], 'Exercise 2: give it a name.'],
  [[exercise('Bench press', ['', ''])], 'Bench press: add at least one set with reps.'],
  [[exercise('Bench press', ['', '60'])], 'Bench press, set 1: reps must be a whole number from 1 to 1000.'],
  [[exercise('Bench press', ['0', '60'])], 'Bench press, set 1: reps must be a whole number from 1 to 1000.'],
  [[exercise('Bench press', ['8.5', '60'])], 'Bench press, set 1: reps must be a whole number from 1 to 1000.'],
  [[exercise('Bench press', ['1001', '60'])], 'Bench press, set 1: reps must be a whole number from 1 to 1000.'],
  [[exercise('Bench press', ['9'.repeat(400), '60'])], 'Bench press, set 1: reps must be a whole number from 1 to 1000.'],
  [[exercise('Bench press', ['8', '-5'])], 'Bench press, set 1: weight must be from 0 to 1000 kg.'],
  [[exercise('Bench press', ['8', 'heavy'])], 'Bench press, set 1: weight must be from 0 to 1000 kg.'],
  [[exercise('Bench press', ['8', '1000.5'])], 'Bench press, set 1: weight must be from 0 to 1000 kg.'],
  [[exercise('Bench press', ['8', '9'.repeat(400)])], 'Bench press, set 1: weight must be from 0 to 1000 kg.'],
  [[exercise('Bench press', ['8', '.'])], 'Bench press, set 1: weight must be from 0 to 1000 kg.'],
  // The set number is the one shown on the card, blank sets included.
  [[exercise('Bench press', ['10', '60'], ['', ''], ['8', '2000'])], 'Bench press, set 3: weight must be from 0 to 1000 kg.'],
  [[exercise('', ['', '']), exercise('', ['8', '20'])], 'Exercise 2: give it a name.'],
])('rejects %j with a message', (exercises, error) => {
  expect(readForm(exercises)).toEqual({ ok: false, error });
});

test('accepts .5 and 5. style kg, and uses the parsed numbers in the text and the sets', () => {
  const result = readForm([exercise('Curl', ['010', '.5'], ['12', '5.'], ['1000', '1000'])]);

  expect(result).toEqual({
    ok: true,
    rawText: 'Curl: 10×0.5kg, 12×5kg, 1000×1000kg',
    sets: [
      { exercise: 'Curl', set: 1, reps: 10, weight_kg: 0.5 },
      { exercise: 'Curl', set: 2, reps: 12, weight_kg: 5 },
      { exercise: 'Curl', set: 3, reps: 1000, weight_kg: 1000 },
    ],
  });
});

test('counts sets from 1 on each card, even for the same exercise name', () => {
  const result = readForm([exercise('Squat', ['5', '100']), exercise('Squat', ['3', '110'])]);

  expect(result.ok && result.sets.map((s) => s.set)).toEqual([1, 1]);
});

test('Use replaces the card\'s sets with last time\'s sets, keeping the name', () => {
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

    const renamed = [{ ...exercises[0], name: 'Bench press ' }, exercises[1]];
    expect(undoAfterChange(undo, exercises, renamed)).toBe(undo);
    const otherEdited = [exercises[0], { ...exercises[1], name: 'Front squat' }];
    expect(undoAfterChange(undo, exercises, otherEdited)).toBe(undo);
  });
});

test('the same limits as the backend: at most 50 exercises and 500 sets in one entry', () => {
  const many = (count: number) => Array.from({ length: count }, (_, i) => exercise(`Exercise ${i + 1}`, ['5', '20']));
  const manySets = Array.from({ length: 501 }, () => ['5', '20'] as [string, string]);

  expect(readForm(many(50)).ok).toBe(true);
  expect(readForm(many(51))).toEqual({ ok: false, error: 'Too many exercises: at most 50 in one entry.' });
  expect(readForm([exercise('Row', ...manySets.slice(0, 500))]).ok).toBe(true);
  expect(readForm([exercise('Row', ...manySets)])).toEqual({ ok: false, error: 'Too many sets: at most 500 in one entry.' });
});
