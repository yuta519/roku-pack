import { summarizeMemberProfile } from '@/domain/member-profile';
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

describe('summarizeMemberProfile', () => {
  const items: FeedItem[] = [
    makeItem({
      id: 'w1',
      author: 'Alex',
      isYou: false,
      started_at: '2026-12-20T10:00:00.000Z',
      finished_at: '2026-12-20T10:45:00.000Z',
      sets: [
        {
          exercise_id: 'e1',
          exercise: 'Bench',
          exercise_ja: '',
          category: 'chest',
          position: 1,
          reps: 10,
          weight_kg: 50,
        },
        { exercise_id: 'e2', exercise: 'Row', exercise_ja: '', category: 'back', position: 2, reps: 8, weight_kg: 60 },
      ],
    }),
    makeItem({
      id: 'w2',
      author: 'Alex',
      isYou: false,
      started_at: '2026-12-22T10:00:00.000Z',
      finished_at: '2026-12-22T10:30:00.000Z',
      sets: [
        {
          exercise_id: 'e1',
          exercise: 'Bench',
          exercise_ja: '',
          category: 'chest',
          position: 1,
          reps: 5,
          weight_kg: 60,
        },
      ],
    }),
    makeItem({
      id: 'w3',
      author: 'Alex',
      isYou: true,
      started_at: '2026-12-23T10:00:00.000Z',
      sets: [
        {
          exercise_id: 'e1',
          exercise: 'Bench',
          exercise_ja: '',
          category: 'chest',
          position: 1,
          reps: 1,
          weight_kg: 100,
        },
      ],
    }),
  ];

  test('filters by author and isYou, computes totals and sorts newest first', () => {
    const summary = summarizeMemberProfile(items, 'Alex', false, 'kg');
    expect(summary.workoutCount).toBe(2);
    expect(summary.totalSets).toBe(3);
    expect(summary.totalVolume).toBe(1280);
    expect(summary.lastActive).toBe('2026-12-22T10:00:00.000Z');
    expect(summary.recentWorkouts.map((w) => w.id)).toEqual(['w2', 'w1']);
    expect(summary.recentWorkouts[1]).toMatchObject({ exerciseCount: 2, setCount: 2 });
  });

  test('converts totalVolume to lb when requested', () => {
    const summary = summarizeMemberProfile(items, 'Alex', false, 'lb');
    expect(summary.weightUnit).toBe('lb');
    expect(summary.totalVolume).toBeCloseTo(2821.9, 1);
  });

  test('returns empty summary when no matching workouts exist', () => {
    const summary = summarizeMemberProfile(items, 'Sam', false, 'kg');
    expect(summary.workoutCount).toBe(0);
    expect(summary.totalSets).toBe(0);
    expect(summary.totalVolume).toBe(0);
    expect(summary.lastActive).toBeNull();
    expect(summary.recentWorkouts).toEqual([]);
  });
});
