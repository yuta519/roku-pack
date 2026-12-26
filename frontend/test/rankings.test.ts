import { computeRankings } from '@/domain/rankings';
import type { FeedItem } from '@/domain/workout/types';

function makeItem(
  overrides: Partial<FeedItem> & { id: string; author: string; isYou: boolean; started_at: string },
): FeedItem {
  return {
    date: overrides.started_at.slice(0, 10),
    finished_at: overrides.started_at,
    sets: [],
    voice_notes: [],
    ...overrides,
  };
}

describe('computeRankings', () => {
  const now = new Date('2026-12-26T12:00:00.000Z');

  const items: FeedItem[] = [
    // Within last 7 days
    makeItem({
      id: 'w1',
      author: 'Alex',
      isYou: false,
      started_at: '2026-12-25T10:00:00.000Z',
      sets: [
        { exercise_id: 'e1', exercise: 'Bench', exercise_ja: '', category: 'chest', position: 1, reps: 10, weight_kg: 50 },
        { exercise_id: 'e2', exercise: 'Row', exercise_ja: '', category: 'back', position: 2, reps: 8, weight_kg: 50 },
      ],
    }),
    makeItem({
      id: 'w2',
      author: 'Alex',
      isYou: false,
      started_at: '2026-12-22T10:00:00.000Z',
      sets: [
        { exercise_id: 'e1', exercise: 'Bench', exercise_ja: '', category: 'chest', position: 1, reps: 5, weight_kg: 60 },
      ],
    }),
    makeItem({
      id: 'w3',
      author: 'Sam',
      isYou: true,
      started_at: '2026-12-24T10:00:00.000Z',
      sets: [
        { exercise_id: 'e1', exercise: 'Squat', exercise_ja: '', category: 'legs', position: 1, reps: 10, weight_kg: 100 },
        { exercise_id: 'e1', exercise: 'Squat', exercise_ja: '', category: 'legs', position: 2, reps: 10, weight_kg: 100 },
      ],
    }),
    // Within last 30 days, outside last 7 days
    makeItem({
      id: 'w4',
      author: 'Maya',
      isYou: false,
      started_at: '2026-12-10T10:00:00.000Z',
      sets: [
        { exercise_id: 'e1', exercise: 'Deadlift', exercise_ja: '', category: 'back', position: 1, reps: 5, weight_kg: 120 },
      ],
    }),
    // Older than 30 days
    makeItem({
      id: 'w5',
      author: 'Maya',
      isYou: false,
      started_at: '2026-11-10T10:00:00.000Z',
      sets: [
        { exercise_id: 'e1', exercise: 'Deadlift', exercise_ja: '', category: 'back', position: 1, reps: 5, weight_kg: 120 },
      ],
    }),
  ];

  test('filters by week, month, and all windows', () => {
    const week = computeRankings(items, 'week', 'workouts', 'kg', now);
    expect(week.map((e) => e.author)).toEqual(['Alex', 'Sam']);

    const month = computeRankings(items, 'month', 'workouts', 'kg', now);
    expect(month.map((e) => e.author)).toEqual(['Alex', 'Sam', 'Maya']);

    const all = computeRankings(items, 'all', 'workouts', 'kg', now);
    expect(all.find((e) => e.author === 'Maya')?.workouts).toBe(2);
  });

  test('ranks by workouts, sets, and volume independently', () => {
    const byWorkouts = computeRankings(items, 'week', 'workouts', 'kg', now);
    expect(byWorkouts.map((e) => [e.author, e.value])).toEqual([
      ['Alex', 2],
      ['Sam', 1],
    ]);

    const bySets = computeRankings(items, 'week', 'sets', 'kg', now);
    expect(bySets.map((e) => [e.author, e.value])).toEqual([
      ['Alex', 3],
      ['Sam', 2],
    ]);

    const byVolume = computeRankings(items, 'week', 'volume', 'kg', now);
    expect(byVolume.map((e) => [e.author, e.value])).toEqual([
      ['Sam', 2000],
      ['Alex', 1200],
    ]);
  });

  test('converts volume to lb when requested', () => {
    const entries = computeRankings(items, 'week', 'volume', 'lb', now);
    expect(entries[0].author).toBe('Sam');
    expect(entries[0].weightUnit).toBe('lb');
    expect(entries[0].value).toBeCloseTo(4409.2, 1);
  });

  test('uses standard competition ranking (1, 1, 3) for ties', () => {
    const tied: FeedItem[] = [
      makeItem({ id: 't1', author: 'Beta', isYou: false, started_at: '2026-12-25T10:00:00.000Z' }),
      makeItem({ id: 't2', author: 'Alpha', isYou: false, started_at: '2026-12-25T10:00:00.000Z' }),
      makeItem({ id: 't3', author: 'Gamma', isYou: false, started_at: '2026-12-25T10:00:00.000Z' }),
      makeItem({ id: 't4', author: 'Gamma', isYou: false, started_at: '2026-12-24T10:00:00.000Z' }),
      makeItem({ id: 't5', author: 'Alpha', isYou: false, started_at: '2026-12-24T10:00:00.000Z' }),
    ];
    const ranked = computeRankings(tied, 'week', 'workouts', 'kg', now);
    expect(ranked.map((e) => [e.author, e.workouts, e.rank])).toEqual([
      ['Alpha', 2, 1],
      ['Gamma', 2, 1],
      ['Beta', 1, 3],
    ]);
  });

  test('returns empty array for empty feed', () => {
    expect(computeRankings([], 'week', 'workouts', 'kg', now)).toEqual([]);
  });

  test('never exposes email or auth metadata', () => {
    const ranked = computeRankings(items, 'all', 'workouts', 'kg', now);
    for (const entry of ranked) {
      expect(entry).not.toHaveProperty('email');
      expect(entry).not.toHaveProperty('google_sub');
    }
  });
});
