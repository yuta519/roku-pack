import {
  BADGE_DEFINITIONS,
  computeBadgesAndCollection,
  computeEvolutionProgress,
  formatBadgeRemainingLabel,
  groupBadges,
} from '@/domain/badges';
import { computePetState } from '@/domain/pet/pet';
import type { WorkoutCard } from '@/domain/workout/types';

function makeWorkout(
  date: string,
  sets: { category: string; reps: number; weight_kg: number }[],
): Pick<WorkoutCard, 'date' | 'started_at' | 'sets'> {
  return {
    date,
    started_at: `${date}T10:00:00.000Z`,
    sets: sets.map((s, idx) => ({
      exercise_id: `e-${idx}`,
      exercise: `Exercise ${idx}`,
      category: s.category,
      position: idx + 1,
      reps: s.reps,
      weight_kg: s.weight_kg,
    })),
  };
}

describe('badges and companion evolution', () => {
  const now = new Date('2026-12-26T12:00:00.000Z');

  test('handles empty cold-start history cleanly', () => {
    const summary = computeBadgesAndCollection([], now);
    expect(summary.unlockedBadgeCount).toBe(0);
    expect(summary.badges).toHaveLength(BADGE_DEFINITIONS.length);
    expect(
      summary.badges.every((b) =>
        b.id.startsWith('level_')
          ? !b.unlocked && b.progress === 1
          : !b.unlocked && b.progress === 0 && b.progressPct === 0,
      ),
    ).toBe(true);
    expect(summary.unlockedCompanionCount).toBe(3); // 3 starters only
    expect(summary.evolution.currentStage).toBe('baby');
    expect(summary.evolution.nextStage).toBe('rookie');
    expect(summary.evolution.progressToNextStagePct).toBe(0);
  });

  test('unlocks milestone, variety, volume, and companion thresholds accurately', () => {
    const workouts = [
      makeWorkout('2026-12-01', [
        { category: 'chest', reps: 10, weight_kg: 100 },
        { category: 'back', reps: 10, weight_kg: 100 },
      ]),
      makeWorkout('2026-12-08', [
        { category: 'legs', reps: 10, weight_kg: 100 },
        { category: 'shoulders', reps: 10, weight_kg: 100 },
      ]),
      makeWorkout('2026-12-15', [{ category: 'arms', reps: 10, weight_kg: 50 }]),
      makeWorkout('2026-12-22', [{ category: 'core', reps: 10, weight_kg: 50 }]),
      makeWorkout('2026-12-25', [{ category: 'chest', reps: 10, weight_kg: 50 }]),
    ];

    const summary = computeBadgesAndCollection(workouts, now);
    const unlockedIds = new Set(summary.badges.filter((b) => b.unlocked).map((b) => b.id));

    expect(unlockedIds.has('first_workout')).toBe(true);
    expect(unlockedIds.has('workouts_5')).toBe(true);
    expect(unlockedIds.has('variety_4')).toBe(true);
    expect(unlockedIds.has('volume_5000')).toBe(true);
    expect(unlockedIds.has('streak_3w')).toBe(true);
    expect(unlockedIds.has('workouts_25')).toBe(false);

    const fox = summary.collection.find((c) => c.id === 'fox');
    const owl = summary.collection.find((c) => c.id === 'owl');
    const otter = summary.collection.find((c) => c.id === 'otter');
    expect(fox?.unlocked).toBe(true); // 5 workouts
    expect(owl?.unlocked).toBe(true); // 4-week streak (weeks of Dec 1, 8, 15, 22)
    expect(otter?.unlocked).toBe(false); // only 7 sets < 100
  });

  test('computes deterministic evolution stage thresholds and progress math', () => {
    // 0 XP -> baby (floor 0, rookie floor = 100 + 150 = 250)
    const baby = computeEvolutionProgress(computePetState([], now));
    expect(baby.currentStage).toBe('baby');
    expect(baby.xpNeededForNextStage).toBe(250);
    expect(baby.progressToNextStagePct).toBe(0);

    // 1 workout with 15 sets -> 50 + 75 = 125 XP -> halfway through baby -> rookie (125 / 250 = 50%)
    const halfBaby = computeEvolutionProgress(
      computePetState(
        [
          makeWorkout(
            '2026-12-25',
            Array.from({ length: 15 }, () => ({ category: 'legs', reps: 5, weight_kg: 50 })),
          ),
        ],
        now,
      ),
    );
    expect(halfBaby.currentStage).toBe('baby');
    expect(halfBaby.xpInStage).toBe(125);
    expect(halfBaby.progressToNextStagePct).toBe(50);

    // Many maxed workouts (200 XP each * 30 = 6000 XP) -> legend (100%, nextStage null)
    const many = Array.from({ length: 30 }, (_, i) =>
      makeWorkout(
        `2026-11-${String((i % 28) + 1).padStart(2, '0')}`,
        Array.from({ length: 30 }, () => ({ category: 'legs', reps: 5, weight_kg: 50 })),
      ),
    );
    const legend = computeEvolutionProgress(computePetState(many, now));
    expect(legend.currentStage).toBe('legend');
    expect(legend.nextStage).toBeNull();
    expect(legend.progressToNextStagePct).toBe(100);
  });

  test('unlocks River Otter at 100 total sets', () => {
    const workouts = [
      makeWorkout(
        '2026-12-20',
        Array.from({ length: 50 }, () => ({ category: 'chest', reps: 5, weight_kg: 20 })),
      ),
      makeWorkout(
        '2026-12-22',
        Array.from({ length: 50 }, () => ({ category: 'back', reps: 5, weight_kg: 20 })),
      ),
    ];
    const summary = computeBadgesAndCollection(workouts, now);
    expect(summary.totals.sets).toBe(100);
    expect(summary.collection.find((c) => c.id === 'otter')?.unlocked).toBe(true);
    expect(summary.badges.find((b) => b.id === 'sets_50')?.unlocked).toBe(true);
    expect(summary.badges.find((b) => b.id === 'sets_250')?.unlocked).toBe(false);
  });

  test('preserves persisted unlocks even with empty workout history', () => {
    const summary = computeBadgesAndCollection([], now, {
      badges: { first_workout: '2026-12-20T10:00:00.000Z' },
      companions: { fox: '2026-12-21T10:00:00.000Z' },
    });

    const firstWorkout = summary.badges.find((b) => b.id === 'first_workout');
    const fox = summary.collection.find((c) => c.id === 'fox');

    expect(summary.unlockedBadgeCount).toBe(1);
    expect(firstWorkout?.unlocked).toBe(true);
    expect(firstWorkout?.progressPct).toBe(100);
    expect(firstWorkout?.unlockedAt).toBe('2026-12-20T10:00:00.000Z');

    expect(summary.unlockedCompanionCount).toBe(4); // 3 starters + fox
    expect(fox?.unlocked).toBe(true);
    expect(fox?.unlockedAt).toBe('2026-12-21T10:00:00.000Z');
  });

  test('defines localized user level milestone badges and tracks evolution.level progress', () => {
    const levelIds = ['level_5', 'level_10', 'level_15', 'level_20', 'level_30', 'level_50'] as const;
    for (const id of levelIds) {
      const def = BADGE_DEFINITIONS.find((b) => b.id === id);
      expect(def).toBeDefined();
      expect(def?.titleJa?.trim().length).toBeGreaterThan(0);
      expect(def?.descriptionJa?.trim().length).toBeGreaterThan(0);
    }

    // 5 maxed workouts (200 XP each = 1000 XP) -> User Level 5+ and below Level 10
    const workouts = Array.from({ length: 5 }, (_, i) =>
      makeWorkout(
        `2026-12-${String(10 + i).padStart(2, '0')}`,
        Array.from({ length: 30 }, () => ({ category: 'legs', reps: 5, weight_kg: 50 })),
      ),
    );
    const summary = computeBadgesAndCollection(workouts, now);
    expect(summary.evolution.level).toBeGreaterThanOrEqual(5);
    expect(summary.evolution.level).toBeLessThan(10);

    const level5 = summary.badges.find((b) => b.id === 'level_5');
    expect(level5?.unlocked).toBe(true);
    expect(level5?.progress).toBe(5);
    expect(level5?.progressPct).toBe(100);

    for (const id of ['level_10', 'level_15', 'level_20', 'level_30', 'level_50'] as const) {
      const badge = summary.badges.find((b) => b.id === id);
      expect(badge?.unlocked).toBe(false);
      expect(badge?.progress).toBe(summary.evolution.level);
    }
  });

  test('tracks distinct long-term training day milestones and groups badges cleanly', () => {
    // 10 distinct days + 1 duplicate workout on day 1 -> still 10 distinct training days
    const workouts = [
      ...Array.from({ length: 10 }, (_, i) =>
        makeWorkout(`2026-12-${String(i + 1).padStart(2, '0')}`, [{ category: 'chest', reps: 10, weight_kg: 50 }]),
      ),
      makeWorkout('2026-12-01', [{ category: 'back', reps: 10, weight_kg: 50 }]),
    ];

    const summary = computeBadgesAndCollection(workouts, now);
    expect(summary.totals.trainingDays).toBe(10);
    expect(summary.badges.find((b) => b.id === 'days_10')?.unlocked).toBe(true);
    expect(summary.badges.find((b) => b.id === 'days_50')?.unlocked).toBe(false);
    expect(summary.badges.find((b) => b.id === 'days_1000')?.target).toBe(1000);

    const groups = groupBadges(summary.badges);
    expect(groups.map((g) => g.id)).toEqual(['training_days', 'levels', 'workouts_sets', 'strength_consistency']);
    const daysGroup = groups.find((g) => g.id === 'training_days');
    expect(daysGroup?.unlockedCount).toBe(1);
    expect(daysGroup?.totalCount).toBe(6);

    expect(formatBadgeRemainingLabel({ progress: 86, target: 100 }, false)).toBe('86 / 100 · 14 to go');
    expect(formatBadgeRemainingLabel({ progress: 86, target: 100 }, true)).toBe('86 / 100・あと14');
  });
});
