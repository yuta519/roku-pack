import type { CardSet, WorkoutSet } from '@/infra/api-client';
import { exerciseDisplayName } from '@/domain/exercises';
import { WORKOUT_LIMITS } from '@/domain/limits';
import { parseKg, parseReps } from '@/features/log/workout-form';
import type { SpeechLanguage } from '@/infra/speech';

export type EditableSet = {
  exercise_id: string;
  exercise: string;
  exercise_ja?: string;
  reps: string;
  kg: string;
};

export function toEditableSets(sets: CardSet[]): EditableSet[] {
  return [...sets]
    .sort((a, b) => a.position - b.position)
    .map((s) => ({
      exercise_id: s.exercise_id,
      exercise: s.exercise,
      exercise_ja: s.exercise_ja,
      reps: String(s.reps),
      kg: String(s.weight_kg),
    }));
}

export function buildUpdatedSets(
  drafts: EditableSet[],
  language: SpeechLanguage = 'en-US',
): { ok: true; sets: WorkoutSet[] } | { ok: false; error: string } {
  if (drafts.length > WORKOUT_LIMITS.sets) {
    return { ok: false, error: `At most ${WORKOUT_LIMITS.sets} sets per workout.` };
  }

  const sets: WorkoutSet[] = [];
  for (const [index, draft] of drafts.entries()) {
    const label = exerciseDisplayName({ name: draft.exercise, name_ja: draft.exercise_ja }, language);
    const reps = parseReps(draft.reps);
    if (reps === null) {
      return { ok: false, error: `${label} set ${index + 1}: reps must be 1–${WORKOUT_LIMITS.reps}.` };
    }
    const weight_kg = parseKg(draft.kg);
    if (weight_kg === null) {
      return { ok: false, error: `${label} set ${index + 1}: weight must be 0–${WORKOUT_LIMITS.kg} kg.` };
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
