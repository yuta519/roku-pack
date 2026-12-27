import {
  type EditableMemberProfile,
  sanitizeEditableProfile,
  type VisibleProfileSnapshot,
} from '@/domain/editable-profile';
import { isPetSpecies } from '@/domain/pet/pet';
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
        {
          exercise_id: 'e1',
          exercise: 'Bench',
          exercise_ja: '',
          category: 'chest',
          position: 1,
          reps: 10,
          weight_kg: 50,
        },
        { exercise_id: 'e2', exercise: 'Row', exercise_ja: '', category: 'back', position: 2, reps: 8, weight_kg: 50 },
      ],
    }),
    makeItem({
      id: 'w2',
      author: 'Alex',
      isYou: false,
      started_at: '2026-12-22T10:00:00.000Z',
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
      author: 'Sam',
      isYou: true,
      started_at: '2026-12-24T10:00:00.000Z',
      sets: [
        {
          exercise_id: 'e1',
          exercise: 'Squat',
          exercise_ja: '',
          category: 'legs',
          position: 1,
          reps: 10,
          weight_kg: 100,
        },
        {
          exercise_id: 'e1',
          exercise: 'Squat',
          exercise_ja: '',
          category: 'legs',
          position: 2,
          reps: 10,
          weight_kg: 100,
        },
      ],
    }),
    // Within last 30 days, outside last 7 days
    makeItem({
      id: 'w4',
      author: 'Maya',
      isYou: false,
      started_at: '2026-12-10T10:00:00.000Z',
      sets: [
        {
          exercise_id: 'e1',
          exercise: 'Deadlift',
          exercise_ja: '',
          category: 'back',
          position: 1,
          reps: 5,
          weight_kg: 120,
        },
      ],
    }),
    // Older than 30 days
    makeItem({
      id: 'w5',
      author: 'Maya',
      isYou: false,
      started_at: '2026-11-10T10:00:00.000Z',
      sets: [
        {
          exercise_id: 'e1',
          exercise: 'Deadlift',
          exercise_ja: '',
          category: 'back',
          position: 1,
          reps: 5,
          weight_kg: 120,
        },
      ],
    }),
  ];

  const profiles: Record<string, EditableMemberProfile> = {
    Alex: sanitizeEditableProfile({
      weightKg: 60,
      region: 'Toronto',
      ageBracket: '20-29',
      visibility: { weightKg: 'friends', region: 'friends', ageBracket: 'friends' },
      email: 'alex@example.com',
      google_sub: 'sub-alex',
    }),
    Sam: sanitizeEditableProfile({
      weightKg: 100,
      region: 'Vancouver',
      ageBracket: '30-39',
      visibility: { weightKg: 'friends', region: 'private', ageBracket: 'friends' },
      email: 'sam@example.com',
    }),
    Maya: sanitizeEditableProfile({
      weightKg: 55,
      region: 'Toronto',
      ageBracket: '20-29',
      visibility: { weightKg: 'private', region: 'friends', ageBracket: 'private' },
    }),
  };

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

  test('filters by opt-in friend-visible region and age bracket only', () => {
    const toronto = computeRankings(items, 'month', 'workouts', 'kg', now, {
      region: 'toronto',
      profilesByMember: profiles,
    });
    expect(toronto.map((e) => e.author)).toEqual(['Alex', 'Maya']);

    const privateRegion = computeRankings(items, 'month', 'workouts', 'kg', now, {
      region: 'Vancouver',
      profilesByMember: profiles,
    });
    expect(privateRegion).toEqual([]);

    const bracket20s = computeRankings(items, 'month', 'workouts', 'kg', now, {
      ageBracket: '20-29',
      profilesByMember: profiles,
    });
    expect(bracket20s.map((e) => e.author)).toEqual(['Alex']);
  });

  test('computes bodyweight-relative ratio only for members with visible weightKg', () => {
    const ratios = computeRankings(items, 'month', 'ratio', 'kg', now, {
      profilesByMember: profiles,
    });
    // Alex: 1200 / 60 = 20, Sam: 2000 / 100 = 20, Maya: private weightKg (excluded)
    expect(ratios.map((e) => [e.author, e.value, e.rank])).toEqual([
      ['Alex', 20, 1],
      ['Sam', 20, 1],
    ]);
  });

  test('returns empty array for empty feed', () => {
    expect(computeRankings([], 'week', 'workouts', 'kg', now)).toEqual([]);
  });

  test('never exposes email or auth metadata', () => {
    const ranked = computeRankings(items, 'all', 'workouts', 'kg', now, {
      profilesByMember: profiles,
    });
    for (const entry of ranked) {
      expect(entry).not.toHaveProperty('email');
      expect(entry).not.toHaveProperty('google_sub');
    }
  });

  test('supports server-filtered VisibleProfileSnapshot entries for region, ageBracket, and ratio', () => {
    const snapshots: Record<string, VisibleProfileSnapshot> = {
      Alex: { weightKg: 60, region: 'Tokyo', ageBracket: '20-29' },
      Sam: { weightKg: 100, ageBracket: '30-39' },
      Maya: { region: 'Tokyo' },
    };

    const byRegion = computeRankings(items, 'month', 'workouts', 'kg', now, {
      region: 'Tokyo',
      profilesByMember: snapshots,
    });
    expect(byRegion.map((e) => e.author)).toEqual(['Alex', 'Maya']);

    const byAge = computeRankings(items, 'month', 'workouts', 'kg', now, {
      ageBracket: '30-39',
      profilesByMember: snapshots,
    });
    expect(byAge.map((e) => e.author)).toEqual(['Sam']);

    const byRatio = computeRankings(items, 'month', 'ratio', 'kg', now, {
      profilesByMember: snapshots,
    });
    expect(byRatio.map((e) => [e.author, e.value, e.rank])).toEqual([
      ['Alex', 20, 1],
      ['Sam', 20, 1],
    ]);
  });

  test('guards unknown pet species cleanly via isPetSpecies', () => {
    expect(isPetSpecies('shiba')).toBe(true);
    expect(isPetSpecies('unknown-species')).toBe(false);
    expect(isPetSpecies(undefined)).toBe(false);
  });
});
