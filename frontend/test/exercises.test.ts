import type { Exercise } from '@/infra/api-client';
import { addExerciseOffer, closeMatch, exerciseDisplayName, exercisesIn, findSameName, mergeCatalog, normaliseName } from '@/domain/exercises';

const ex = (id: string, category: Exercise['category'], name: string): Exercise => ({ id, category, name });
const catalog = [ex('1', 'chest', 'Incline press'), ex('2', 'chest', 'Bench press'), ex('3', 'legs', 'Squat'), ex('4', 'chest', 'Dip')];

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
