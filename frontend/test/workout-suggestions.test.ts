import type { WorkoutItem } from '@/domain/current-workout';
import {
  completedExerciseIdsFromWorkout,
  detectActiveCategory,
  SUGGESTION_CATEGORIES,
  suggestNextExercises,
} from '@/domain/workout-suggestions';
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

describe('in-workout next-exercises engine', () => {
  const catalog: Exercise[] = [
    makeExercise('chest-fly', 'Dumbbell Fly', 'chest'),
    makeExercise('chest-bench', 'Bench Press', 'chest'),
    makeExercise('chest-incline-bench', 'Incline Bench Press', 'chest'),
    makeExercise('chest-db-press', 'Dumbbell Press', 'chest'),
    makeExercise('chest-incline-db', 'Incline Dumbbell Press', 'chest'),
    makeExercise('back-pulldown', 'Lat Pulldown', 'back'),
  ];

  test('SUGGESTION_CATEGORIES contains the 7 workout categories', () => {
    expect(SUGGESTION_CATEGORIES).toEqual(['chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'cardio']);
  });

  test('suggestNextExercises returns up to 3 exercises in compound/similarity order', () => {
    const picked = suggestNextExercises({
      category: 'chest',
      catalog,
      history: [],
      completedIds: new Set(),
      skippedIds: new Set(),
    });
    expect(picked.map((e) => e.id)).toEqual(['chest-bench', 'chest-incline-bench', 'chest-db-press']);
  });

  test('completing #1 keeps #2 and #3 and pulls in #4', () => {
    const next = suggestNextExercises({
      category: 'chest',
      catalog,
      history: [],
      completedIds: new Set(['chest-bench']),
      skippedIds: new Set(),
    });
    expect(next.map((e) => e.id)).toEqual(['chest-incline-bench', 'chest-db-press', 'chest-incline-db']);
  });

  test('skipping an exercise excludes it and pulls in the next candidate', () => {
    const next = suggestNextExercises({
      category: 'chest',
      catalog,
      history: [],
      completedIds: new Set(['chest-bench']),
      skippedIds: new Set(['chest-incline-bench']),
    });
    expect(next.map((e) => e.id)).toEqual(['chest-db-press', 'chest-incline-db', 'chest-fly']);
  });

  test('deduplicates aliases and boosts exercises performed frequently in history', () => {
    const catalogWithAlias: Exercise[] = [...catalog, makeExercise('alias-fly', 'Dumbbell Fly', 'chest')];
    const history: WorkoutCard[] = [
      makeCard('w1', '2026-12-20T10:00:00Z', [
        { exercise_id: 'alias-fly', exercise: 'Dumbbell Fly', category: 'chest', position: 1, reps: 10, weight_kg: 12 },
      ]),
      makeCard('w2', '2026-12-22T10:00:00Z', [
        { exercise_id: 'chest-fly', exercise: 'Dumbbell Fly', category: 'chest', position: 1, reps: 10, weight_kg: 12 },
      ]),
      makeCard('w3', '2026-12-24T10:00:00Z', [
        {
          exercise_id: 'chest-db-press',
          exercise: 'Dumbbell Press',
          category: 'chest',
          position: 1,
          reps: 10,
          weight_kg: 22,
        },
      ]),
      makeCard('w4', '2026-12-25T10:00:00Z', [
        {
          exercise_id: 'chest-db-press',
          exercise: 'Dumbbell Press',
          category: 'chest',
          position: 1,
          reps: 10,
          weight_kg: 22,
        },
      ]),
    ];

    const next = suggestNextExercises({
      category: 'chest',
      catalog: catalogWithAlias,
      history,
      completedIds: new Set(),
      skippedIds: new Set(),
      aliases: { 'alias-fly': 'chest-fly' },
      limit: 5,
    });

    // Deduplicated: alias-fly does not appear alongside chest-fly.
    expect(next.filter((e) => e.name === 'Dumbbell Fly')).toHaveLength(1);
    // Dumbbell Press (rank 2 - 2*0.6 = 0.8) bubbles ahead of Incline Bench Press (rank 1) and Bench Press (rank 0 < 0.8).
    expect(next[0].id).toBe('chest-bench');
    expect(next[1].id).toBe('chest-db-press');
  });

  test('detectActiveCategory returns the most recent valid category or null', () => {
    expect(detectActiveCategory([])).toBeNull();
    const voiceOnly: WorkoutItem[] = [{ id: 'v1', kind: 'voice', text: 'warmup', created_at: '2026-12-26T10:00:00Z' }];
    expect(detectActiveCategory(voiceOnly)).toBeNull();

    const mixed: WorkoutItem[] = [
      {
        id: 's1',
        kind: 'sets',
        created_at: '2026-12-26T10:05:00Z',
        sets: [{ exercise_id: 'chest-bench', exercise: 'Bench Press', category: 'chest', reps: 8, weight_kg: 60 }],
      },
      {
        id: 's2',
        kind: 'sets',
        created_at: '2026-12-26T10:15:00Z',
        sets: [{ exercise_id: 'back-pulldown', exercise: 'Lat Pulldown', category: 'back', reps: 10, weight_kg: 50 }],
      },
    ];
    expect(detectActiveCategory(mixed)).toBe('back');
  });

  test('completedExerciseIdsFromWorkout resolves aliases for logged sets', () => {
    const items: WorkoutItem[] = [
      { id: 'v1', kind: 'voice', text: 'note', created_at: '2026-12-26T10:00:00Z' },
      {
        id: 's1',
        kind: 'sets',
        created_at: '2026-12-26T10:05:00Z',
        sets: [{ exercise_id: 'local-bench', exercise: 'Bench Press', category: 'chest', reps: 8, weight_kg: 60 }],
      },
    ];
    const completed = completedExerciseIdsFromWorkout(items, { 'local-bench': 'chest-bench' });
    expect(completed).toEqual(new Set(['chest-bench']));
  });
});
