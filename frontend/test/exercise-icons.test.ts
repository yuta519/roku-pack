import { categoryIcon } from '@/ui/category-icons';
import { DEFAULT_EXERCISE_ICON, exerciseIcon } from '@/ui/exercise-icons';

describe('exerciseIcon', () => {
  test('returns dedicated icons for all 40 new per-exercise pictograms', () => {
    const newExercises = [
      'ab wheel rollout',
      'barbell row',
      'bulgarian split squat',
      'cable fly',
      'calf raise',
      'chest press machine',
      'chest-supported row',
      'chin-up',
      'crunch',
      'cycling',
      'deadlift',
      'dip',
      'dumbbell curl',
      'dumbbell fly',
      'dumbbell press',
      'dumbbell row',
      'dumbbell shoulder press',
      'face pull',
      'hammer curl',
      'hanging leg raise',
      'incline bench press',
      'incline dumbbell curl',
      'incline dumbbell fly',
      'incline dumbbell press',
      'lat pulldown',
      'lateral raise',
      'leg curl',
      'leg extension',
      'leg press',
      'mid row',
      'pec fly',
      'push-up',
      'rear delt fly',
      'romanian deadlift',
      'rowing',
      'seated cable row',
      'skull crusher',
      'smith machine squat',
      'stair climber',
      'triceps pushdown',
    ];

    for (const name of newExercises) {
      expect(exerciseIcon(name, 'other')).toBeDefined();
      expect(exerciseIcon(name, 'other')).not.toBe(DEFAULT_EXERCISE_ICON);
    }
  });

  test('normalizes case and whitespace', () => {
    expect(exerciseIcon('  Dumbbell   Curl  ', 'arms')).toBe(exerciseIcon('dumbbell curl', 'arms'));
    expect(exerciseIcon('ROMANIAN\t\tDEADLIFT', 'legs')).toBe(exerciseIcon('romanian deadlift', 'legs'));
    expect(exerciseIcon('BENCH   PRESS', 'other')).toBe(categoryIcon('chest'));
  });

  test('maps space-separated aliases for push-up, pull-up, chin-up, and chest-supported row', () => {
    expect(exerciseIcon('push up', 'chest')).toBe(exerciseIcon('push-up', 'chest'));
    expect(exerciseIcon('Push Up', 'other')).toBe(exerciseIcon('push-up', 'other'));
    expect(exerciseIcon('pull up', 'other')).toBe(categoryIcon('back'));
    expect(exerciseIcon('pull-up', 'other')).toBe(categoryIcon('back'));
    expect(exerciseIcon('chin up', 'back')).toBe(exerciseIcon('chin-up', 'back'));
    expect(exerciseIcon('Chin Up', 'other')).toBe(exerciseIcon('chin-up', 'other'));
    expect(exerciseIcon('chest supported row', 'back')).toBe(exerciseIcon('chest-supported row', 'back'));
    expect(exerciseIcon('Chest Supported Row', 'other')).toBe(exerciseIcon('chest-supported row', 'other'));
  });

  test('maps the 7 existing category-matched exercises to their category pictograms', () => {
    expect(exerciseIcon('Bench press', 'other')).toBe(categoryIcon('chest'));
    expect(exerciseIcon('Pull-up', 'other')).toBe(categoryIcon('back'));
    expect(exerciseIcon('Squat', 'other')).toBe(categoryIcon('legs'));
    expect(exerciseIcon('Overhead press', 'other')).toBe(categoryIcon('shoulders'));
    expect(exerciseIcon('Barbell curl', 'other')).toBe(categoryIcon('arms'));
    expect(exerciseIcon('Plank', 'other')).toBe(categoryIcon('core'));
    expect(exerciseIcon('Running', 'other')).toBe(categoryIcon('cardio'));
  });

  test('falls back to DEFAULT_EXERCISE_ICON for unknown or empty exercises', () => {
    expect(exerciseIcon('Turkish Get-Up', 'core')).toBe(DEFAULT_EXERCISE_ICON);
    expect(exerciseIcon('Unknown Exercise', 'shoulders')).toBe(DEFAULT_EXERCISE_ICON);
    expect(exerciseIcon('Unknown Exercise')).toBe(DEFAULT_EXERCISE_ICON);
    expect(exerciseIcon(undefined, 'legs')).toBe(DEFAULT_EXERCISE_ICON);
    expect(exerciseIcon('   ')).toBe(DEFAULT_EXERCISE_ICON);
  });
});
