import { CATEGORIES, type Category } from '@/domain/categories';
import { toDisplayWeight, type WeightUnit } from '@/domain/weight-unit';
import { emptyExercise, type FormExercise, type FormSet } from '@/features/log/workout-form';
import type { Exercise, WorkoutCard } from '@/infra/api-client';

let pendingRepeatWorkout: WorkoutCard | null = null;

export function setPendingRepeatWorkout(card: WorkoutCard): void {
  pendingRepeatWorkout = card;
}

export function consumePendingRepeatWorkout(): WorkoutCard | null {
  const card = pendingRepeatWorkout;
  pendingRepeatWorkout = null;
  return card;
}

export function buildRepeatTemplate(
  card: WorkoutCard,
  catalog: Exercise[],
  weightUnit: WeightUnit = 'kg',
): FormExercise[] {
  if (!card.sets.length) return [];

  const catalogById = new Map<string, Exercise>(catalog.map((exercise) => [exercise.id, exercise]));
  const groups = new Map<string, { exercise: Exercise; sets: FormSet[] }>();

  for (const set of card.sets) {
    const key = set.exercise_id || set.exercise;
    let group = groups.get(key);
    if (!group) {
      const category: Category = CATEGORIES.find((c) => c.id === set.category)?.id ?? 'other';
      const exercise: Exercise = catalogById.get(set.exercise_id) ?? {
        id: set.exercise_id,
        name: set.exercise,
        name_ja: set.exercise_ja || undefined,
        category,
      };
      group = { exercise, sets: [] };
      groups.set(key, group);
    }
    group.sets.push({
      kg: set.weight_kg > 0 ? String(toDisplayWeight(set.weight_kg, weightUnit)) : '',
      reps: String(set.reps),
    });
  }

  return Array.from(groups.values(), ({ exercise, sets }) => ({
    ...emptyExercise(),
    category: exercise.category,
    exercise,
    sets,
  }));
}
