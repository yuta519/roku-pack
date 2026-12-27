import {
  addSets,
  addVoiceNote,
  addVoiceNotes,
  duplicateItem,
  finishWorkout,
  isStale,
  minutesSince,
  type NewSet,
  type OpenWorkout,
  removeItem,
  startWorkout,
} from '@/domain/current-workout';

// The test script sets TZ=America/Toronto (UTC-5 in December).
const START = new Date('2026-12-15T18:00:00Z');
const at = (minutes: number) => new Date(START.getTime() + minutes * 60_000);
const BENCH = { exercise_id: 'bench-id', exercise: 'Bench press', category: 'chest' };
const SQUAT = { exercise_id: 'squat-id', exercise: 'Squat', category: 'legs' };
const set = (exercise: typeof BENCH, reps: number, weight_kg: number): NewSet => ({ ...exercise, reps, weight_kg });

function added(w: OpenWorkout, result: ReturnType<typeof addSets>): OpenWorkout {
  if (!result.ok) throw new Error(result.error);
  expect(result.workout).not.toBe(w);
  return result.workout;
}

test('Start makes a Workout with its id, local start time and date, and nothing in it', () => {
  expect(startWorkout(START, 'w-1')).toEqual({
    id: 'w-1',
    started_at: '2026-12-15T13:00:00-05:00',
    date: '2026-12-15',
    items: [],
  });
});

test('each Save adds one item: a voice note, or the sets of one form Save', () => {
  let w = startWorkout(START, 'w-1');
  w = added(w, addVoiceNote(w, 'bench 60 for 10', at(5)));
  w = added(w, addSets(w, [set(BENCH, 10, 60), set(BENCH, 8, 60)], at(10)));

  expect(w.items.map((i) => i.kind)).toEqual(['voice', 'sets']);
  expect(w.items[0]).toMatchObject({ kind: 'voice', text: 'bench 60 for 10', created_at: '2026-12-15T13:05:00-05:00' });
  expect(new Set(w.items.map((i) => i.id)).size).toBe(2);
});

test('removing an item removes all of it', () => {
  let w = startWorkout(START, 'w-1');
  w = added(w, addSets(w, [set(BENCH, 10, 60)], at(1)));
  w = added(w, addVoiceNote(w, 'note', at(2)));

  expect(removeItem(w, w.items[0].id).items.map((i) => i.kind)).toEqual(['voice']);
});

test('Finish makes the Workout to send: positions over the whole Workout, in the order added, and voice notes', () => {
  let w = startWorkout(START, 'w-1');
  w = added(w, addSets(w, [set(BENCH, 10, 60), set(BENCH, 8, 60)], at(10)));
  w = added(w, addVoiceNote(w, 'felt strong', at(20)));
  w = added(w, addSets(w, [set(SQUAT, 5, 100)], at(30)));

  expect(finishWorkout(w, at(42).getTime())).toEqual({
    ok: true,
    workout: {
      id: 'w-1',
      date: '2026-12-15',
      started_at: '2026-12-15T13:00:00-05:00',
      finished_at: '2026-12-15T13:42:00-05:00',
      sets: [
        { exercise_id: 'bench-id', position: 1, reps: 10, weight_kg: 60 },
        { exercise_id: 'bench-id', position: 2, reps: 8, weight_kg: 60 },
        { exercise_id: 'squat-id', position: 3, reps: 5, weight_kg: 100 },
      ],
      voice_notes: [{ text: 'felt strong', created_at: '2026-12-15T13:20:00-05:00' }],
    },
    exercises: {
      'bench-id': { name: 'Bench press', category: 'chest' },
      'squat-id': { name: 'Squat', category: 'legs' },
    },
  });
});

test('Finish needs at least one item', () => {
  expect(finishWorkout(startWorkout(START), at(5).getTime())).toEqual({
    ok: false,
    error: 'Add a voice note or a set first.',
  });
});

test('after 12 hours it is stale; Finish then ends it at its last item', () => {
  let w = startWorkout(START, 'w-1');
  w = added(w, addVoiceNote(w, 'late note', at(90)));

  expect(isStale(w, at(12 * 60).getTime())).toBe(false);
  expect(isStale(w, at(12 * 60 + 1).getTime())).toBe(true);
  const finished = finishWorkout(w, at(30 * 60).getTime());
  expect(finished.ok && finished.workout.finished_at).toBe('2026-12-15T14:30:00-05:00');
});

test('recovering a stale Workout: items added now still finish within 12 hours, notes stamped inside it', () => {
  let w = startWorkout(START, 'w-1');
  w = added(w, addVoiceNote(w, 'forgot to add this yesterday', at(30 * 60)));

  const finished = finishWorkout(w, at(30 * 60).getTime());
  expect(finished.ok && finished.workout.finished_at).toBe('2026-12-16T01:00:00-05:00');
  expect(finished.ok && finished.workout.voice_notes).toEqual([
    { text: 'forgot to add this yesterday', created_at: '2026-12-16T01:00:00-05:00' },
  ]);
});

test('minutes since Start, never below 0', () => {
  const w = startWorkout(START);

  expect(minutesSince(w, at(42.9).getTime())).toBe(42);
  expect(minutesSince(w, at(-5).getTime())).toBe(0);
});

test('the same limits as the backend: 100 sets, 20 voice notes of up to 2,000 characters', () => {
  let w = startWorkout(START);
  w = added(
    w,
    addSets(
      w,
      Array.from({ length: 100 }, () => set(BENCH, 1, 1)),
      at(1),
    ),
  );
  expect(addSets(w, [set(BENCH, 1, 1)], at(2))).toEqual({
    ok: false,
    error: 'Too many sets: at most 100 in one workout.',
  });

  let v = startWorkout(START);
  for (let i = 0; i < 20; i++) v = added(v, addVoiceNote(v, 'x', at(i)));
  expect(addVoiceNote(v, 'x', at(21))).toEqual({
    ok: false,
    error: 'Too many voice notes: at most 20 in one workout.',
  });
  expect(addVoiceNote(startWorkout(START), 'a'.repeat(2001), at(1))).toEqual({
    ok: false,
    error: 'Too long to save. Please shorten it.',
  });
  expect(addVoiceNote(startWorkout(START), 'a'.repeat(2000), at(1)).ok).toBe(true);
});

test('a blank voice note or an empty form Save adds nothing', () => {
  expect(addVoiceNote(startWorkout(START), '  ', at(1)).ok).toBe(false);
  expect(addSets(startWorkout(START), [], at(1)).ok).toBe(false);
});

describe('duplicateItem', () => {
  test('duplicates a voice item with a new id and timestamp', () => {
    let w = startWorkout(START, 'w-1');
    w = added(w, addVoiceNote(w, 'bench 60 for 8', at(5)));

    const res = duplicateItem(w, w.items[0].id, at(10));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.workout.items).toHaveLength(2);
    expect(res.workout.items[1]).toMatchObject({
      kind: 'voice',
      text: 'bench 60 for 8',
      created_at: '2026-12-15T13:10:00-05:00',
    });
    expect(res.workout.items[1].id).not.toBe(w.items[0].id);
  });

  test('duplicates a sets item with cloned set objects and a new id', () => {
    let w = startWorkout(START, 'w-1');
    w = added(w, addSets(w, [set(BENCH, 10, 60), set(BENCH, 8, 60)], at(5)));

    const res = duplicateItem(w, w.items[0].id, at(12));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.workout.items).toHaveLength(2);
    expect(res.workout.items[1]).toMatchObject({
      kind: 'sets',
      sets: [set(BENCH, 10, 60), set(BENCH, 8, 60)],
      created_at: '2026-12-15T13:12:00-05:00',
    });
    expect(res.workout.items[1].id).not.toBe(w.items[0].id);
  });

  test('enforces workout limits when duplicating', () => {
    let w = startWorkout(START);
    w = added(
      w,
      addSets(
        w,
        Array.from({ length: 100 }, () => set(BENCH, 1, 1)),
        at(1),
      ),
    );
    expect(duplicateItem(w, w.items[0].id, at(2))).toEqual({
      ok: false,
      error: 'Too many sets: at most 100 in one workout.',
    });

    let v = startWorkout(START);
    for (let i = 0; i < 20; i++) v = added(v, addVoiceNote(v, 'x', at(i)));
    expect(duplicateItem(v, v.items[0].id, at(21))).toEqual({
      ok: false,
      error: 'Too many voice notes: at most 20 in one workout.',
    });
  });

  test('returns error when itemId is not found', () => {
    const w = startWorkout(START, 'w-1');
    expect(duplicateItem(w, 'missing-id', at(5))).toEqual({ ok: false, error: 'Nothing to repeat.' });
  });
});

test('one line, one item: lines added together stay separate voice notes', () => {
  const w = added(
    startWorkout(START),
    addVoiceNotes(startWorkout(START), [' bench 100lb 10 ', '', 'bench 100lb 10'], at(5)),
  );
  expect(w.items.map((i) => i.kind === 'voice' && i.text)).toEqual(['bench 100lb 10', 'bench 100lb 10']);
  expect(new Set(w.items.map((i) => i.id)).size).toBe(2);
  // All or none: a batch that would pass the 20-note limit adds nothing.
  let v = startWorkout(START);
  for (let i = 0; i < 19; i++) v = added(v, addVoiceNote(v, 'x', at(i)));
  expect(addVoiceNotes(v, ['a', 'b'], at(20)).ok).toBe(false);
});
