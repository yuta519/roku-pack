import type { Entry } from '../src/entry';
import { findLastTime, formatShortDate, formatLastSets, lastTimeKey } from '../src/last-time';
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
      { reps: 10, weight_kg: 60 },
      { reps: 8, weight_kg: 60 },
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
    sets: [{ reps: 12, weight_kg: 50 }],
  });
});

test('sets with no workouts row (not fully saved) are skipped', () => {
  const lastTime = findLastTime([workout('a', '2026-12-01', '18:00:00')], [...sheetSets, row('half', 'Bench press', 1, 1, 1)], []);

  expect(lastTime.get(lastTimeKey('Bench press'))?.date).toBe('2026-12-01');
});

test('two cards with the same name in one entry: all their sets, in the order saved', () => {
  const sets = [row('b', 'Squat', 1, 5, 100), row('b', 'Squat', 1, 3, 110)];

  expect(findLastTime(sheetWorkouts, sets, []).get(lastTimeKey('squat'))?.sets).toEqual([
    { reps: 5, weight_kg: 100 },
    { reps: 3, weight_kg: 110 },
  ]);
});

test('formats the date and the sets as on the card', () => {
  expect(formatShortDate('2026-12-08')).toBe('Dec 8');
  expect(formatLastSets([{ reps: 10, weight_kg: 60 }, { reps: 8, weight_kg: 62.5 }])).toBe('60×10, 62.5×8');
});
