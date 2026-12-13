import type { Entry } from '../src/entry';
import { findLastTime, formatLastSets, formatPastSet, formatShortDate, lastSetNumbered, lastTimeKey } from '../src/last-time';
import type { SheetSetRow } from '../src/sheets-client';

const workout = (id: string, date: string, time: string): Entry => ({
  id,
  date,
  raw_text: '',
  created_at: `${date}T${time}-05:00`,
});
const row = (entry_id: string, exercise: string, set: number, reps: number, weight_kg: number): SheetSetRow => ({
  entry_id,
  exercise,
  set,
  reps,
  weight_kg,
});

const sheetWorkouts = [workout('a', '2026-12-01', '18:00:00'), workout('b', '2026-12-08', '18:00:00')];
const sheetSets = [
  row('a', 'Bench press', 1, 10, 55),
  row('b', 'Bench press', 1, 10, 60),
  row('b', 'Bench press', 2, 8, 60),
  row('b', 'Squat', 1, 5, 100),
];

test('finds the most recent entry with the same name, trimmed and in any case', () => {
  const lastTime = findLastTime(sheetWorkouts, sheetSets, []);

  expect(lastTime.get(lastTimeKey('  bench PRESS '))).toEqual({
    date: '2026-12-08',
    sets: [
      { set: 1, reps: 10, weight_kg: 60 },
      { set: 2, reps: 8, weight_kg: 60 },
    ],
  });
  expect(lastTime.get(lastTimeKey('Deadlift'))).toBeUndefined();
});

test('an entry still waiting in the outbox counts, and is newer than the sheet', () => {
  const waiting: Entry = {
    ...workout('w', '2026-12-11', '07:00:00'),
    sets: [{ exercise: 'bench press', set: 1, reps: 12, weight_kg: 50 }],
  };

  expect(findLastTime(sheetWorkouts, sheetSets, [waiting]).get(lastTimeKey('Bench press'))).toEqual({
    date: '2026-12-11',
    sets: [{ set: 1, reps: 12, weight_kg: 50 }],
  });
});

test('sets with no workouts row (not fully saved) are skipped', () => {
  const lastTime = findLastTime([workout('a', '2026-12-01', '18:00:00')], [...sheetSets, row('half', 'Bench press', 1, 1, 1)], []);

  expect(lastTime.get(lastTimeKey('Bench press'))?.date).toBe('2026-12-01');
});

test('rows sorted in the sheet still map set 1 to 1, by the stored set number', () => {
  const sets = [row('b', 'Bench press', 2, 8, 60), row('b', 'Bench press', 3, 6, 60), row('b', 'Bench press', 1, 10, 60)];

  const last = findLastTime(sheetWorkouts, sets, []).get(lastTimeKey('bench press'))!;

  expect(last.sets.map((s) => s.set)).toEqual([1, 2, 3]);
  expect(lastSetNumbered(last, 1)).toEqual({ set: 1, reps: 10, weight_kg: 60 });
  expect(lastSetNumbered(last, 3)).toEqual({ set: 3, reps: 6, weight_kg: 60 });
  expect(lastSetNumbered(last, 4)).toBeUndefined();
});

test('two cards with the same name in one entry merge, by set number; equal numbers keep the order saved', () => {
  const sets = [row('b', 'Squat', 1, 5, 100), row('b', 'Squat', 2, 5, 100), row('b', 'Squat', 1, 3, 110)];

  const last = findLastTime(sheetWorkouts, sets, []).get(lastTimeKey('squat'))!;

  expect(last.sets).toEqual([
    { set: 1, reps: 5, weight_kg: 100 },
    { set: 1, reps: 3, weight_kg: 110 },
    { set: 2, reps: 5, weight_kg: 100 },
  ]);
  // The Last column shows the first set saved with that number.
  expect(lastSetNumbered(last, 1)).toEqual({ set: 1, reps: 5, weight_kg: 100 });
});

test('formats the date and the sets as on the card', () => {
  expect(formatShortDate('2026-12-08')).toBe('Dec 8');
  // With the unit, so it cannot be confused with History's "10×60kg".
  expect(formatPastSet({ set: 1, reps: 10, weight_kg: 60 })).toBe('60 kg × 10');
  expect(formatLastSets([{ set: 1, reps: 10, weight_kg: 60 }, { set: 2, reps: 8, weight_kg: 62.5 }])).toBe('60 kg × 10, 62.5 kg × 8');
});
