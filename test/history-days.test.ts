import type { Entry } from '../src/entry';
import { buildHistoryDays, dayTitle } from '../src/history';
import type { SheetSetRow } from '../src/sheets-client';

const today = new Date(2025, 11, 11, 20, 0, 0); // Thu Dec 11 2025, local time

const entry = (id: string, date: string, time: string, raw_text = id): Entry => ({
  id,
  date,
  raw_text,
  created_at: `${date}T${time}-05:00`,
});
const setRow = (entry_id: string, exercise: string, reps: number, weight_kg: number): SheetSetRow => ({
  entry_id,
  exercise,
  set: 1,
  reps,
  weight_kg,
});

test.each([
  ['2025-12-11', 'Today · Thu Dec 11'],
  ['2025-12-10', 'Yesterday · Wed Dec 10'],
  ['2025-12-08', 'Mon Dec 8'],
  ['2024-12-31', 'Tue Dec 31'],
])('the day header for %s is "%s"', (date, title) => {
  expect(dayTitle(date, today)).toBe(title);
});

test('groups by date, newest day first, entries newest first inside a day', () => {
  const rows = [entry('a', '2025-12-08', '18:00:00'), entry('b', '2025-12-11', '07:00:00'), entry('c', '2025-12-11', '19:00:00')];

  const days = buildHistoryDays([], rows, [], today);

  expect(days.map((d) => [d.title, d.items.map((i) => i.id)])).toEqual([
    ['Today · Thu Dec 11', ['c', 'b']],
    ['Mon Dec 8', ['a']],
  ]);
});

test('stats count form entries only: distinct exercises, sets, and kg × reps', () => {
  const rows = [entry('f1', '2025-12-11', '07:00:00'), entry('voice', '2025-12-11', '08:00:00', 'bench 60 kilo 10 reps')];
  const sets = [
    setRow('f1', 'Bench press', 10, 62.5),
    setRow('f1', 'Bench press', 8, 62.5),
    setRow('f1', 'Squat', 8, 80),
    setRow('f1', 'squat ', 8, 80),
    setRow('f1', 'Squat', 6, 85),
  ];

  const [day] = buildHistoryDays([], rows, sets, today);

  // 625 + 500 + 640 + 640 + 510 = 2,915
  expect(day.stats).toBe('2 exercises · 5 sets · 2,915 kg');
});

test('a waiting form entry counts from its own sets, and is marked waiting', () => {
  const waiting: Entry = {
    ...entry('w', '2025-12-08', '18:00:00'),
    sets: [
      { exercise: 'Bench press', set: 1, reps: 10, weight_kg: 60 },
      { exercise: 'Bench press', set: 2, reps: 8, weight_kg: 60 },
    ],
  };

  const [day] = buildHistoryDays([waiting], [], [], today);

  expect(day.stats).toBe('1 exercise · 2 sets · 1,080 kg');
  expect(day.items).toEqual([expect.objectContaining({ id: 'w', waiting: true })]);
});

test('a day with only voice notes has no stats; bodyweight adds no kg', () => {
  const days = buildHistoryDays(
    [],
    [entry('v', '2025-12-10', '07:00:00'), entry('p', '2025-12-09', '07:00:00')],
    [setRow('p', 'Pull-up', 12, 0)],
    today,
  );

  expect(days.map((d) => d.stats)).toEqual([null, '1 exercise · 1 set · 0 kg']);
});

test('an entry both waiting and in the sheet shows once, as waiting; rows with no date go last', () => {
  const a = entry('a', '2025-12-11', '07:00:00');
  const noDate: Entry = { id: 'x', date: '', raw_text: 'typed by hand', created_at: '' };

  const days = buildHistoryDays([a], [a, noDate], [], today);

  expect(days.map((d) => [d.title, d.items.map((i) => [i.id, i.waiting])])).toEqual([
    ['Today · Thu Dec 11', [['a', true]]],
    ['No date', [['x', false]]],
  ]);
});
