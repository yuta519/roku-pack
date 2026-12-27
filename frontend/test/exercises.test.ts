import {
  addExerciseOffer,
  closeMatch,
  exerciseDisplayName,
  exercisesIn,
  findSameName,
  mergeCatalog,
  normaliseName,
  recentExercises,
  searchAllExercises,
} from '@/domain/exercises';
import type { Exercise, WorkoutCard } from '@/infra/api-client';

const ex = (id: string, category: Exercise['category'], name: string): Exercise => ({ id, category, name });
const catalog = [
  ex('1', 'chest', 'Incline press'),
  ex('2', 'chest', 'Bench press'),
  ex('3', 'legs', 'Squat'),
  ex('4', 'chest', 'Dip'),
];

test('a category lists its exercises by name; the search matches any part, in any case', () => {
  expect(exercisesIn(catalog, 'chest', '').map((e) => e.name)).toEqual(['Bench press', 'Dip', 'Incline press']);
  expect(exercisesIn(catalog, 'chest', ' PRESS').map((e) => e.name)).toEqual(['Bench press', 'Incline press']);
  expect(exercisesIn(catalog, 'back', '')).toEqual([]);
});

test('the same name in a category ignores case and spaces', () => {
  expect(findSameName(catalog, 'chest', ' bench  PRESS ')?.id).toBe('2');
  expect(findSameName(catalog, 'chest', 'benchpress')?.id).toBe('2');
  expect(findSameName(catalog, 'legs', 'Bench press')).toBeUndefined();
});

test('names are trimmed and inner spaces collapsed, as the backend does', () => {
  expect(normaliseName('  Lat   pulldown ')).toBe('Lat pulldown');
});

test('the catalog shows waiting exercises too, once', () => {
  const merged = mergeCatalog(catalog.slice(0, 2), [ex('2', 'chest', 'Bench press'), ex('9', 'back', 'Row')]);

  expect(merged.map((e) => e.id)).toEqual(['1', '2', '9']);
});

describe('when "+ Add exercise" shows', () => {
  const legs = [ex('6', 'legs', 'Squat'), ex('7', 'legs', 'Romanian deadlift')];

  test('not for an empty search, nor for a name already listed (ignoring case and spaces)', () => {
    expect(addExerciseOffer(legs, 'legs', '  ')).toBe('none');
    expect(addExerciseOffer(legs, 'legs', ' squat ')).toBe('none');
  });

  test('as the button when nothing matches; only as a small link below matches', () => {
    expect(addExerciseOffer(legs, 'legs', 'Leg press')).toBe('button');
    expect(addExerciseOffer(legs, 'legs', 'Squ')).toBe('link');
  });

  test('"Did you mean" names a close name in the category: a start of it, or one or two letters off', () => {
    expect(closeMatch(legs, 'legs', 'Squ')?.name).toBe('Squat');
    expect(closeMatch(legs, 'legs', 'squats')?.name).toBe('Squat');
    expect(closeMatch(legs, 'legs', 'Sqaut')?.name).toBe('Squat');
    expect(closeMatch(legs, 'legs', 'Leg press')).toBeUndefined();
    // A longer name that starts with an existing one is a different exercise.
    expect(closeMatch(legs, 'legs', 'Squat jump')).toBeUndefined();
    expect(closeMatch(legs, 'back', 'Squ')).toBeUndefined();
    expect(closeMatch(legs, 'legs', 'S')).toBeUndefined();
  });
});

describe('Japanese names', () => {
  const bench: Exercise = { id: '2', category: 'chest', name: 'Bench press', name_ja: 'ベンチプレス' };
  const dip: Exercise = { id: '4', category: 'chest', name: 'Dip' };

  test('display follows the language switch, falling back to English', () => {
    expect(exerciseDisplayName(bench, 'ja-JP')).toBe('ベンチプレス');
    expect(exerciseDisplayName(bench, 'en-US')).toBe('Bench press');
    expect(exerciseDisplayName(dip, 'ja-JP')).toBe('Dip');
  });

  test('search and same-name match either name', () => {
    expect(exercisesIn([bench, dip], 'chest', 'ベンチ').map((e) => e.id)).toEqual(['2']);
    expect(exercisesIn([bench, dip], 'chest', 'プレス').map((e) => e.id)).toEqual(['2']);
    expect(findSameName([bench], 'chest', 'ベンチプレス')?.id).toBe('2');
    expect(addExerciseOffer([bench], 'chest', 'ベンチプレス')).toBe('none');
  });
});

describe('searchAllExercises', () => {
  const bilingual: Exercise[] = [
    { id: '1', category: 'chest', name: 'Bench press', name_ja: 'ベンチプレス' },
    { id: '2', category: 'legs', name: 'Squat', name_ja: 'スクワット' },
    { id: '3', category: 'back', name: 'Lat pulldown', name_ja: 'ラットプルダウン' },
    { id: '4', category: 'legs', name: 'Leg press' },
  ];

  test('returns empty for blank queries', () => {
    expect(searchAllExercises(bilingual, '')).toEqual([]);
    expect(searchAllExercises(bilingual, '   ')).toEqual([]);
  });

  test('matches across all categories by English or Japanese name, sorted by English name', () => {
    expect(searchAllExercises(bilingual, 'press').map((e) => e.id)).toEqual(['1', '4']);
    expect(searchAllExercises(bilingual, 'スクワ').map((e) => e.id)).toEqual(['2']);
    expect(searchAllExercises(bilingual, 'プル').map((e) => e.id)).toEqual(['3']);
  });
});

describe('recentExercises', () => {
  const items: Exercise[] = [
    ex('1', 'chest', 'Bench press'),
    ex('2', 'legs', 'Squat'),
    ex('3', 'back', 'Row'),
    ex('4', 'shoulders', 'Overhead press'),
    ex('5', 'arms', 'Curl'),
    ex('6', 'core', 'Plank'),
    ex('7', 'cardio', 'Run'),
  ];

  const card = (id: string, started_at: string, exerciseIds: string[]): WorkoutCard => ({
    id,
    date: started_at.slice(0, 10),
    started_at,
    finished_at: started_at,
    voice_notes: [],
    sets: exerciseIds.map((exercise_id, i) => ({
      exercise_id,
      position: i + 1,
      reps: 10,
      weight_kg: 50,
      exercise: exercise_id,
      category: 'other',
    })),
  });

  test('orders most-recently-used first, deduplicates via aliases, skips missing catalog items, and caps at limit', () => {
    const history = [
      card('w1', '2026-12-01T10:00:00Z', ['1', '2', '3']),
      card('w2', '2026-12-03T10:00:00Z', ['4', 'local-1', 'missing']),
      card('w3', '2026-12-02T10:00:00Z', ['5', '6', '7']),
    ];
    const aliases = { 'local-1': '1' };

    expect(recentExercises(history, items, aliases).map((e) => e.id)).toEqual(['4', '1', '5', '6', '7', '2']);
    expect(recentExercises(history, items, aliases, 3).map((e) => e.id)).toEqual(['4', '1', '5']);
    expect(recentExercises([], items, aliases)).toEqual([]);
  });
});
