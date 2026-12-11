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

const MAX_REPS = 1000;
const MAX_KG = 1000;

// Whole number 1–1000, or null.
function parseReps(text: string): number | null {
  const reps = text.trim();
  if (!/^\d+$/.test(reps)) return null;
  const value = Number(reps);
  return Number.isSafeInteger(value) && value >= 1 && value <= MAX_REPS ? value : null;
}

// 0–1000 with decimals ("60", "2,5", ".5", "5."); empty means bodyweight (0). Null if not valid.
function parseKg(text: string): number | null {
  const kg = text.trim().replace(',', '.');
  if (!kg) return 0;
  if (!/^(\d+\.?\d*|\.\d+)$/.test(kg)) return null;
  const value = Number(kg);
  return Number.isFinite(value) && value >= 0 && value <= MAX_KG ? value : null;
}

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
      const reps = parseReps(set.reps);
      if (reps === null) return { ok: false, error: 'Reps must be a whole number from 1 to 1000.' };
      const kg = parseKg(set.kg);
      if (kg === null) return { ok: false, error: 'Weight must be a number from 0 to 1000.' };

      sets.push({ exercise: name, set: index + 1, reps, weight_kg: kg });
      parts.push(`${reps}×${kg}kg`);
    }
    lines.push(`${name}: ${parts.join(', ')}`);
  }

  if (lines.length === 0) return { ok: false, error: 'Add an exercise name and at least one set with reps.' };
  return { ok: true, rawText: lines.join('\n'), sets };
}
