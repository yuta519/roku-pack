import type { SetRow } from './entry';

// What the boxes hold, as typed.
export type FormSet = { reps: string; kg: string };
export type FormExercise = { name: string; sets: FormSet[] };

export type FormResult = { ok: true; rawText: string; sets: SetRow[] } | { ok: false; error: string };

export const emptyExercise = (): FormExercise => ({ name: '', sets: [{ reps: '', kg: '' }] });

// "Use" on the last-time line: the card's sets become last time's sets.
export const withLastSets = (exercise: FormExercise, sets: { reps: number; weight_kg: number }[]): FormExercise => ({
  ...exercise,
  sets: sets.map((set) => ({ reps: String(set.reps), kg: String(set.weight_kg) })),
});

// Whether "Use" would replace something the user typed.
export const hasTypedSets = (exercise: FormExercise) => exercise.sets.some((set) => !isBlankSet(set));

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

  for (const [cardIndex, exercise] of exercises.entries()) {
    const name = exercise.name.trim();
    if (!name && exercise.sets.every(isBlankSet)) continue;
    // Errors name the card and set as shown on screen, blank sets included.
    const place = name || `Exercise ${cardIndex + 1}`;
    if (!name) return { ok: false, error: `${place}: give it a name.` };

    const parts: string[] = [];
    for (const [setIndex, set] of exercise.sets.entries()) {
      if (isBlankSet(set)) continue;
      const reps = parseReps(set.reps);
      if (reps === null) return { ok: false, error: `${place}, set ${setIndex + 1}: reps must be a whole number from 1 to 1000.` };
      const kg = parseKg(set.kg);
      if (kg === null) return { ok: false, error: `${place}, set ${setIndex + 1}: weight must be from 0 to 1000 kg.` };

      // Saved sets count from 1 without the blank ones.
      sets.push({ exercise: name, set: parts.length + 1, reps, weight_kg: kg });
      parts.push(`${reps}×${kg}kg`);
    }
    if (parts.length === 0) return { ok: false, error: `${place}: add at least one set with reps.` };
    lines.push(`${name}: ${parts.join(', ')}`);
  }

  if (lines.length === 0) return { ok: false, error: 'Add an exercise name and at least one set with reps.' };
  return { ok: true, rawText: lines.join('\n'), sets };
}
