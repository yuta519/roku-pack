import { exerciseDisplayName } from '@/domain/exercises';
import { WORKOUT_LIMITS } from '@/domain/limits';
import { KG_PER_LB, toDisplayWeight, type WeightUnit } from '@/domain/weight-unit';
import { parseReps, parseWeightKg } from '@/features/log/workout-form';
import type { CardSet, Exercise, WorkoutSet } from '@/infra/api-client';
import type { SpeechLanguage } from '@/infra/speech';

export type EditableSet = {
  exercise_id: string;
  exercise: string;
  exercise_ja?: string;
  reps: string;
  kg: string;
};

export function duplicateSetAt(
  drafts: EditableSet[],
  index: number,
  maxSets: number = WORKOUT_LIMITS.sets,
): EditableSet[] {
  if (index < 0 || index >= drafts.length || drafts.length >= maxSets) {
    return drafts;
  }
  const source = drafts[index];
  const copy: EditableSet = {
    exercise_id: source.exercise_id,
    exercise: source.exercise,
    exercise_ja: source.exercise_ja,
    reps: source.reps,
    kg: source.kg,
  };
  return [...drafts.slice(0, index + 1), copy, ...drafts.slice(index + 1)];
}

export function replaceSetExerciseAt(drafts: EditableSet[], index: number, exercise: Exercise): EditableSet[] {
  if (index < 0 || index >= drafts.length) {
    return drafts;
  }
  return drafts.map((item, i) =>
    i === index
      ? {
          ...item,
          exercise_id: exercise.id,
          exercise: exercise.name,
          exercise_ja: exercise.name_ja,
        }
      : item,
  );
}


export function removeSetAt(drafts: EditableSet[], index: number): EditableSet[] {
  if (index < 0 || index >= drafts.length) {
    return drafts;
  }
  return [...drafts.slice(0, index), ...drafts.slice(index + 1)];
}

export function appendExerciseSet(
  drafts: EditableSet[],
  exercise: Exercise,
  maxSets: number = WORKOUT_LIMITS.sets,
): EditableSet[] {
  if (drafts.length >= maxSets) {
    return drafts;
  }
  return [
    ...drafts,
    {
      exercise_id: exercise.id,
      exercise: exercise.name,
      exercise_ja: exercise.name_ja,
      reps: '',
      kg: '',
    },
  ];
}

export function toEditableSets(sets: CardSet[], unit: WeightUnit = 'kg'): EditableSet[] {
  return [...sets]
    .sort((a, b) => a.position - b.position)
    .map((s) => ({
      exercise_id: s.exercise_id,
      exercise: s.exercise,
      exercise_ja: s.exercise_ja,
      reps: String(s.reps),
      kg: String(toDisplayWeight(s.weight_kg, unit)),
    }));
}

export function buildUpdatedSets(
  drafts: EditableSet[],
  language: SpeechLanguage = 'en-US',
  unit: WeightUnit = 'kg',
): { ok: true; sets: WorkoutSet[] } | { ok: false; error: string } {
  if (drafts.length > WORKOUT_LIMITS.sets) {
    return { ok: false, error: `At most ${WORKOUT_LIMITS.sets} sets per workout.` };
  }

  const maxDisplay = unit === 'lb' ? Math.floor(WORKOUT_LIMITS.kg / KG_PER_LB) : WORKOUT_LIMITS.kg;
  const sets: WorkoutSet[] = [];
  for (const [index, draft] of drafts.entries()) {
    const label = exerciseDisplayName({ name: draft.exercise, name_ja: draft.exercise_ja }, language);
    const reps = parseReps(draft.reps);
    if (reps === null) {
      return { ok: false, error: `${label} set ${index + 1}: reps must be 1–${WORKOUT_LIMITS.reps}.` };
    }
    const weight_kg = parseWeightKg(draft.kg, unit);
    if (weight_kg === null) {
      return { ok: false, error: `${label} set ${index + 1}: weight must be 0–${maxDisplay} ${unit}.` };
    }
    sets.push({
      exercise_id: draft.exercise_id,
      position: index + 1,
      reps,
      weight_kg,
    });
  }

  return { ok: true, sets };
}
