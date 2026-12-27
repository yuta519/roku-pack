import type { Category } from '@/domain/categories';
import { toDisplayWeight, type WeightUnit } from '@/domain/weight-unit';

export type TrainingPlanSource = 'manual' | 'ai';

export type PlannedExercise = {
  exercise_id: string;
  exercise: string;
  exercise_ja?: string;
  category: Category;
  target_sets: number;
  target_reps: number;
  target_weight_kg: number;
  notes?: string;
};

export type TrainingPlan = {
  id: string;
  title: string;
  notes: string;
  exercises: PlannedExercise[];
  source: TrainingPlanSource;
  created_at: string;
  updated_at: string;
};

export type PlanExerciseInput = {
  exercise_id?: string;
  exercise?: string;
  target_sets: number;
  target_reps: number;
  target_weight_kg?: number;
  notes?: string;
};

export type CreateTrainingPlanInput = {
  title: string;
  notes?: string;
  exercises: PlanExerciseInput[];
  source?: TrainingPlanSource;
};

export type UpdateTrainingPlanInput = {
  planId: string;
  title?: string;
  notes?: string;
  exercises?: PlanExerciseInput[];
};

export function formatPlanSummary(plan: TrainingPlan): string {
  const count = plan.exercises.length;
  const totalSets = plan.exercises.reduce((sum, ex) => sum + ex.target_sets, 0);
  return `${count} ${count === 1 ? 'exercise' : 'exercises'} · ${totalSets} ${totalSets === 1 ? 'set' : 'sets'}`;
}

export function formatPlannedExerciseTarget(ex: PlannedExercise, unit: WeightUnit): string {
  if (ex.target_weight_kg > 0) {
    return `${ex.target_sets} × ${ex.target_reps} @ ${toDisplayWeight(ex.target_weight_kg, unit)} ${unit}`;
  }
  return `${ex.target_sets} × ${ex.target_reps}`;
}
