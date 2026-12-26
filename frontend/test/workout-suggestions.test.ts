import { suggestWorkouts, toNewSets } from '@/domain/workout-suggestions';
import type { Exercise, WorkoutCard } from '@/infra/api-client';

function makeExercise(id: string, name: string, category: Exercise['category']): Exercise {
  return { id, name, name_ja: '', category };
}

function makeCard(id: string, started_at: string, sets: WorkoutCard['sets']): WorkoutCard {
  return {
    id,
    date: started_at.slice(0, 10),
    started_at,
    finished_at: started_at,
    sets,
    voice_notes: [],
  };
}

describe('suggestWorkouts', () => {
  const catalog: Exercise[] = [
    makeExercise('c1', 'Bench Press', 'chest'),
    makeExercise('c2', 'Incline Press', 'chest'),
    makeExercise('b1', 'Lat Pulldown', 'back'),
    makeExercise('l1', 'Squat', 'legs'),
    makeExercise('s1', 'Overhead Press', 'shoulders'),
    makeExercise('a1', 'Bicep Curl', 'arms'),
    makeExercise('cr1', 'Plank', 'core'),
  ];

  test('returns 3 distinct starter suggestions on cold start', () => {
    const suggestions = suggestWorkouts([], catalog, {}, '2026-12-26');
    expect(suggestions).toHaveLength(3);
    expect(new Set(suggestions.map((s) => s.id)).size).toBe(3);
    for (const s of suggestions) {
      expect(s.mode).toBe('starter');
      expect(s.exercises.length).toBeGreaterThanOrEqual(1);
      for (const ex of s.exercises) {
        expect(ex.sets).toBeGreaterThanOrEqual(1);
      }
    }
  });

  test('is deterministic for the same dateKey', () => {
    const first = suggestWorkouts([], catalog, {}, '2026-12-26');
    const second = suggestWorkouts([], catalog, {}, '2026-12-26');
    expect(second).toEqual(first);
  });

  test('rotates away from recently trained categories in personalized mode', () => {
    const history: WorkoutCard[] = [
      makeCard('w1', '2026-12-25T10:00:00.000Z', [
        { exercise_id: 'c1', exercise: 'Bench Press', category: 'chest', position: 1, reps: 8, weight_kg: 60 },
        { exercise_id: 'b1', exercise: 'Lat Pulldown', category: 'back', position: 2, reps: 10, weight_kg: 50 },
      ]),
    ];

    const suggestions = suggestWorkouts(history, catalog, {}, '2026-12-26');
    expect(suggestions).toHaveLength(3);
    const primaryCats = suggestions.map((s) => s.categories[0]);
    expect(primaryCats).not.toContain('chest');
    expect(primaryCats).not.toContain('back');
    for (const s of suggestions) {
      expect(s.mode).toBe('personalized');
    }
  });

  test('reuses prior set weight and reps through aliases', () => {
    const history: WorkoutCard[] = [
      makeCard('w1', '2026-12-01T10:00:00.000Z', [
        { exercise_id: 'old-squat', exercise: 'Squat', category: 'legs', position: 1, reps: 6, weight_kg: 95 },
      ]),
      makeCard('w2', '2026-12-25T10:00:00.000Z', [
        { exercise_id: 'c1', exercise: 'Bench Press', category: 'chest', position: 1, reps: 8, weight_kg: 60 },
        { exercise_id: 'b1', exercise: 'Lat Pulldown', category: 'back', position: 2, reps: 10, weight_kg: 50 },
        { exercise_id: 's1', exercise: 'Overhead Press', category: 'shoulders', position: 3, reps: 8, weight_kg: 35 },
        { exercise_id: 'a1', exercise: 'Bicep Curl', category: 'arms', position: 4, reps: 12, weight_kg: 12 },
        { exercise_id: 'cr1', exercise: 'Plank', category: 'core', position: 5, reps: 1, weight_kg: 0 },
      ]),
    ];

    const suggestions = suggestWorkouts(history, catalog, { 'old-squat': 'l1' }, '2026-12-26');
    const legs = suggestions.find((s) => s.categories[0] === 'legs');
    expect(legs).toBeDefined();
    expect(legs?.exercises[0]).toMatchObject({ exercise_id: 'l1', reps: 6, weight_kg: 95 });
  });

  test('toNewSets expands exercises according to set count', () => {
    const suggestions = suggestWorkouts([], catalog, {}, '2026-12-26');
    const expectedCount = suggestions[0].exercises.reduce((sum, ex) => sum + ex.sets, 0);
    const sets = toNewSets(suggestions[0]);
    expect(sets).toHaveLength(expectedCount);
    expect(sets[0]).toHaveProperty('exercise_id');
    expect(sets[0]).toHaveProperty('exercise');
    expect(sets[0]).toHaveProperty('category');
  });

  test('handles empty catalog cleanly', () => {
    const suggestions = suggestWorkouts([], [], {}, '2026-12-26');
    expect(suggestions).toHaveLength(3);
    expect(suggestions.every((s) => s.exercises.length === 3)).toBe(true);
  });
});
