import type { SetRow } from './entry';

// What the boxes hold, as typed.
export type FormSet = { reps: string; kg: string };
export type FormExercise = { name: string; sets: FormSet[] };

export type FormResult = { ok: true; rawText: string; sets: SetRow[] } | { ok: false; error: string };

export const emptyExercise = (): FormExercise => ({ name: '', sets: [{ reps: '', kg: '' }] });

export function addSet(exercise: FormExercise): FormExercise {
  const last = exercise.sets[exercise.sets.length - 1] ?? { reps: '', kg: '' };
  return { ...exercise, sets: [...exercise.sets, { ...last }] };
}

const isBlankSet = (set: FormSet) => !set.reps.trim() && !set.kg.trim();

export function readForm(exercises: FormExercise[]): FormResult {
  const sets: SetRow[] = [];
  const lines: string[] = [];

  for (const exercise of exercises) {
    const name = exercise.name.trim();
    const filledSets = exercise.sets.filter((set) => !isBlankSet(set));
    if (!name && filledSets.length === 0) continue;
    if (!name) return { ok: false, error: 'Give each exercise a name.' };
    if (filledSets.length === 0) return { ok: false, error: 'Each exercise needs at least one set with reps.' };

    const parts: string[] = [];
    for (const [index, set] of filledSets.entries()) {
      const reps = set.reps.trim();
      if (!/^\d+$/.test(reps) || Number(reps) === 0) return { ok: false, error: 'Reps must be a whole number above 0.' };
      // Empty kg means bodyweight.
      const kg = set.kg.trim().replace(',', '.') || '0';
      if (!/^\d+(\.\d+)?$/.test(kg)) return { ok: false, error: 'Weight must be a number, 0 or more.' };

      sets.push({ exercise: name, set: index + 1, reps: Number(reps), weight_kg: Number(kg) });
      parts.push(`${Number(reps)}×${Number(kg)}kg`);
    }
    lines.push(`${name}: ${parts.join(', ')}`);
  }

  if (lines.length === 0) return { ok: false, error: 'Add an exercise name and at least one set with reps.' };
  return { ok: true, rawText: lines.join('\n'), sets };
}
