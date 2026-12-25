import { categoryIcon } from '@/ui/category-icons';
import { exerciseIcon } from '@/ui/exercise-icons';

describe('exerciseIcon', () => {
  test('returns dedicated icons for all 20 new per-exercise pictograms', () => {
    const newExercises = [
      'bulgarian split squat',
      'cable fly',
      'calf raise',
      'chest press machine',
      'crunch',
      'deadlift',
      'dip',
      'dumbbell curl',
      'dumbbell fly',
      'dumbbell shoulder press',
      'hammer curl',
      'incline bench press',
      'incline dumbbell press',
      'lat pulldown',
      'leg curl',
      'leg extension',
      'leg press',
      'pec fly',
      'push-up',
      'romanian deadlift',
    ];

    for (const name of newExercises) {
      expect(exerciseIcon(name, 'other')).toBeDefined();
    }
  });

  test('normalizes case and whitespace', () => {
    expect(exerciseIcon('  Dumbbell   Curl  ', 'arms')).toBe(exerciseIcon('dumbbell curl', 'arms'));
    expect(exerciseIcon('ROMANIAN\t\tDEADLIFT', 'legs')).toBe(exerciseIcon('romanian deadlift', 'legs'));
    expect(exerciseIcon('BENCH   PRESS', 'other')).toBe(categoryIcon('chest'));
  });

  test('maps space-separated aliases for push-up and pull-up', () => {
    expect(exerciseIcon('push up', 'chest')).toBe(exerciseIcon('push-up', 'chest'));
    expect(exerciseIcon('Push Up', 'other')).toBe(exerciseIcon('push-up', 'other'));
    expect(exerciseIcon('pull up', 'other')).toBe(categoryIcon('back'));
    expect(exerciseIcon('pull-up', 'other')).toBe(categoryIcon('back'));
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

  test('falls back to categoryIcon or neutral other icon for unknown or empty exercises', () => {
    expect(exerciseIcon('Turkish Get-Up', 'core')).toBe(categoryIcon('core'));
    expect(exerciseIcon('Unknown Exercise', 'shoulders')).toBe(categoryIcon('shoulders'));
    expect(exerciseIcon('Unknown Exercise')).toBe(categoryIcon('other'));
    expect(exerciseIcon(undefined, 'legs')).toBe(categoryIcon('legs'));
    expect(exerciseIcon('   ')).toBe(categoryIcon('other'));
  });
});
