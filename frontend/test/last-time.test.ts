import { findLastTime, formatLastSets, formatPastSet, formatShortDate, lastSetNumbered } from '@/domain/last-time';
import type { CardSet, WorkoutCard } from '@/infra/api-client';

const s = (exercise_id: string, position: number, reps: number, weight_kg: number): CardSet => ({
  exercise_id,
  exercise: exercise_id,
  category: 'chest',
  position,
  reps,
  weight_kg,
});
const card = (id: string, date: string, sets: CardSet[]): WorkoutCard => ({
  id,
  date,
  started_at: `${date}T18:00:00-05:00`,
  finished_at: `${date}T19:00:00-05:00`,
  sets,
  voice_notes: [],
});

const cards = [
  card('a', '2026-12-01', [s('bench', 1, 10, 55)]),
  card('b', '2026-12-08', [s('bench', 1, 10, 60), s('squat', 2, 5, 100), s('bench', 3, 8, 60)]),
];

test('per exercise id: the most recent Workout with it; set numbers come from the order in the Workout', () => {
  const lastTime = findLastTime(cards);

  expect(lastTime.get('bench')).toEqual({
    date: '2026-12-08',
    sets: [
      { set: 1, reps: 10, weight_kg: 60 },
      { set: 2, reps: 8, weight_kg: 60 },
    ],
  });
  expect(lastTime.get('squat')).toEqual({ date: '2026-12-08', sets: [{ set: 1, reps: 5, weight_kg: 100 }] });
  expect(lastTime.get('deadlift')).toBeUndefined();
});

test('sets are read by position, however they are sorted', () => {
  const shuffled = [card('c', '2026-12-09', [s('bench', 2, 8, 70), s('bench', 1, 10, 70)])];

  expect(
    findLastTime(shuffled)
      .get('bench')!
      .sets.map((x) => x.reps),
  ).toEqual([10, 8]);
});

test('ids are swapped for canonical ones first, so a waiting Workout and the catalog agree', () => {
  const waiting = [card('w', '2026-12-10', [s('local-row', 1, 12, 40)])];

  expect(findLastTime(waiting, { 'local-row': 'row' }).get('row')).toEqual({
    date: '2026-12-10',
    sets: [{ set: 1, reps: 12, weight_kg: 40 }],
  });
});

test('the newest by start time wins, wherever it is in the list', () => {
  expect(findLastTime([...cards].reverse()).get('bench')!.date).toBe('2026-12-08');
});

test('formatting', () => {
  const last = findLastTime(cards).get('bench')!;

  expect(formatShortDate('2026-12-08')).toBe('Dec 8');
  expect(formatPastSet({ set: 1, reps: 10, weight_kg: 60 })).toBe('60 kg × 10');
  expect(formatLastSets(last.sets)).toBe('60 kg × 10, 60 kg × 8');
  expect(lastSetNumbered(last, 2)).toEqual({ set: 2, reps: 8, weight_kg: 60 });

  expect(formatPastSet({ set: 1, reps: 12, weight_kg: 0 }, 'kg')).toBe('BW × 12');
  expect(formatPastSet({ set: 1, reps: 12, weight_kg: 0 }, 'lb')).toBe('BW × 12');
  expect(formatPastSet({ set: 1, reps: 5, weight_kg: 61.2 }, 'lb')).toBe('134.9 lb × 5');
  expect(
    formatLastSets(
      [
        { set: 1, reps: 10, weight_kg: 61.2 },
        { set: 2, reps: 8, weight_kg: 0 },
      ],
      'lb',
    ),
  ).toBe('134.9 lb × 10, BW × 8');
});
