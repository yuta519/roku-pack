import {
  formatPlannedExerciseTarget,
  formatPlanSummary,
  type PlannedExercise,
  type TrainingPlan,
} from '@/domain/training-plans';

const makeExercise = (overrides: Partial<PlannedExercise> = {}): PlannedExercise => ({
  exercise_id: 'ex-1',
  exercise: 'Bench Press',
  category: 'chest',
  target_sets: 3,
  target_reps: 8,
  target_weight_kg: 60,
  ...overrides,
});

const makePlan = (exercises: PlannedExercise[]): TrainingPlan => ({
  id: 'plan-1',
  title: 'Push Day',
  notes: '',
  exercises,
  source: 'manual',
  created_at: '2026-12-20T10:00:00Z',
  updated_at: '2026-12-20T10:00:00Z',
});

describe('formatPlannedExerciseTarget', () => {
  test('formats weighted exercises in kg and lb', () => {
    const ex = makeExercise({ target_sets: 4, target_reps: 6, target_weight_kg: 100 });
    expect(formatPlannedExerciseTarget(ex, 'kg')).toBe('4 × 6 @ 100 kg');
    expect(formatPlannedExerciseTarget(ex, 'lb')).toBe('4 × 6 @ 220.5 lb');
  });

  test('omits weight for bodyweight exercises (target_weight_kg === 0)', () => {
    const ex = makeExercise({
      exercise: 'Pull-up',
      category: 'back',
      target_sets: 3,
      target_reps: 10,
      target_weight_kg: 0,
    });
    expect(formatPlannedExerciseTarget(ex, 'kg')).toBe('3 × 10');
    expect(formatPlannedExerciseTarget(ex, 'lb')).toBe('3 × 10');
  });

  test('omits weight when target_weight_kg is negative', () => {
    const ex = makeExercise({ target_sets: 2, target_reps: 12, target_weight_kg: -5 });
    expect(formatPlannedExerciseTarget(ex, 'kg')).toBe('2 × 12');
    expect(formatPlannedExerciseTarget(ex, 'lb')).toBe('2 × 12');
  });

  test('preserves decimal kg weights and rounds converted lb to 1 decimal place', () => {
    const ex = makeExercise({ target_sets: 3, target_reps: 5, target_weight_kg: 62.5 });
    expect(formatPlannedExerciseTarget(ex, 'kg')).toBe('3 × 5 @ 62.5 kg');
    expect(formatPlannedExerciseTarget(ex, 'lb')).toBe('3 × 5 @ 137.8 lb');
  });
});

describe('formatPlanSummary', () => {
  test('formats empty plan', () => {
    expect(formatPlanSummary(makePlan([]))).toBe('0 exercises · 0 sets');
  });

  test('uses singular labels for 1 exercise and 1 set', () => {
    expect(formatPlanSummary(makePlan([makeExercise({ target_sets: 1 })]))).toBe('1 exercise · 1 set');
  });

  test('uses singular exercise and plural sets when one exercise has multiple sets', () => {
    expect(formatPlanSummary(makePlan([makeExercise({ target_sets: 4 })]))).toBe('1 exercise · 4 sets');
  });

  test('sums sets across multiple exercises with plural labels', () => {
    const plan = makePlan([
      makeExercise({ exercise_id: 'ex-1', target_sets: 4 }),
      makeExercise({ exercise_id: 'ex-2', exercise: 'Overhead Press', category: 'shoulders', target_sets: 3 }),
      makeExercise({ exercise_id: 'ex-3', exercise: 'Lateral Raise', category: 'shoulders', target_sets: 3 }),
    ]);
    expect(formatPlanSummary(plan)).toBe('3 exercises · 10 sets');
  });
});
