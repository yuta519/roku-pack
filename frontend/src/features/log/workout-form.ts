import type { Category } from '@/domain/categories';
import type { NewSet } from '@/domain/current-workout';
import { exerciseDisplayName } from '@/domain/exercises';
import { WORKOUT_LIMITS } from '@/domain/limits';
import { KG_PER_LB, toDisplayWeight, toKg, type WeightUnit } from '@/domain/weight-unit';
import type { Exercise } from '@/infra/api-client';
import type { SpeechLanguage } from '@/infra/speech';

// What the boxes hold, as typed.
export type FormSet = { reps: string; kg: string };
// `id` stays with the card when other cards are added or removed. `category` is the one being browsed until
// an exercise is picked.
export type FormExercise = { id: number; category: Category | null; exercise: Exercise | null; sets: FormSet[] };

export type FormResult = { ok: true; sets: NewSet[] } | { ok: false; error: string };

let lastCardId = 0;
export const emptyExercise = (): FormExercise => ({
  id: ++lastCardId,
  category: null,
  exercise: null,
  sets: [{ reps: '', kg: '' }],
});

// "Use" on the last-time line: the card's sets become last time's sets.
export const withLastSets = (
  exercise: FormExercise,
  sets: { reps: number; weight_kg: number }[],
  unit: WeightUnit = 'kg',
): FormExercise => ({
  ...exercise,
  sets: sets.map((set) => ({ reps: String(set.reps), kg: String(toDisplayWeight(set.weight_kg, unit)) })),
});

// Whether "Use" would replace something the user typed.
export const hasTypedSets = (exercise: FormExercise) => exercise.sets.some((set) => !isBlankSet(set));

// Unsaved input Finish asks about: a set with numbers (a picked exercise alone is not).
export const formHasDraft = (exercises: FormExercise[]) => exercises.some(hasTypedSets);

// How long "Replaced · Undo" stays after Use replaced typed sets.
export const UNDO_MS = 6000;

// The typed sets Use replaced on one card, until expiresAt.
export type Undo = { cardId: number; sets: FormSet[]; expiresAt: number } | null;

type PastSets = { reps: number; weight_kg: number }[];

// "Use": the card's sets become last time's. Undo is offered only if the card had typed sets.
export function applyLastTime(
  exercises: FormExercise[],
  cardId: number,
  last: PastSets,
  now: number,
  unit: WeightUnit = 'kg',
) {
  const card = exercises.find((e) => e.id === cardId);
  const undo: Undo = card && hasTypedSets(card) ? { cardId, sets: card.sets, expiresAt: now + UNDO_MS } : null;
  return { exercises: exercises.map((e) => (e.id === cardId ? withLastSets(e, last, unit) : e)), undo };
}

export const isUndoActive = (undo: Undo, now: number): undo is NonNullable<Undo> =>
  undo !== null && now < undo.expiresAt;

// Puts the typed sets back on that card only. Unchanged if Undo has expired or the card is gone.
export function undoLastTime(exercises: FormExercise[], undo: Undo, now: number): FormExercise[] {
  if (!isUndoActive(undo, now) || !exercises.some((e) => e.id === undo.cardId)) return exercises;
  return exercises.map((e) => (e.id === undo.cardId ? { ...e, sets: undo.sets } : e));
}

// After an edit: Undo ends if its card was removed or that card's sets were changed.
export function undoAfterChange(undo: Undo, before: FormExercise[], after: FormExercise[]): Undo {
  if (!undo) return null;
  const was = before.find((e) => e.id === undo.cardId);
  const now = after.find((e) => e.id === undo.cardId);
  return now && was && now.sets === was.sets ? undo : null;
}

export function addSet(exercise: FormExercise): FormExercise {
  const last = exercise.sets[exercise.sets.length - 1] ?? { reps: '', kg: '' };
  return { ...exercise, sets: [...exercise.sets, { ...last }] };
}

const isBlankSet = (set: FormSet) => !set.reps.trim() && !set.kg.trim();

const { reps: MAX_REPS, kg: MAX_KG } = WORKOUT_LIMITS;

// Whole number 1–1000, or null.
export function parseReps(text: string): number | null {
  const reps = text.trim();
  if (!/^\d+$/.test(reps)) return null;
  const value = Number(reps);
  return Number.isSafeInteger(value) && value >= 1 && value <= MAX_REPS ? value : null;
}

// 0–1000 kg (converted from lb when unit is 'lb') with decimals ("60", "2,5", ".5", "5."); empty means bodyweight (0). Null if not valid.
export function parseWeightKg(text: string, unit: WeightUnit = 'kg'): number | null {
  const raw = text.trim().replace(',', '.');
  if (!raw) return 0;
  if (!/^(\d+\.?\d*|\.\d+)$/.test(raw)) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return null;
  const kg = toKg(value, unit);
  return Number.isFinite(kg) && kg >= 0 && kg <= MAX_KG ? kg : null;
}

// 0–1000 with decimals ("60", "2,5", ".5", "5."); empty means bodyweight (0). Null if not valid.
export function parseKg(text: string): number | null {
  return parseWeightKg(text, 'kg');
}

// The sets of one form Save, in card order. Errors name the card and set as shown on screen.
export function readForm(
  exercises: FormExercise[],
  language: SpeechLanguage = 'en-US',
  unit: WeightUnit = 'kg',
): FormResult {
  const sets: NewSet[] = [];
  const maxDisplay = unit === 'lb' ? Math.floor(MAX_KG / KG_PER_LB) : MAX_KG;

  for (const [cardIndex, card] of exercises.entries()) {
    const exercise = card.exercise;
    if (!exercise && card.sets.every(isBlankSet)) continue;
    if (!exercise) return { ok: false, error: `Exercise ${cardIndex + 1}: pick an exercise.` };

    let count = 0;
    for (const [setIndex, set] of card.sets.entries()) {
      if (isBlankSet(set)) continue;
      const reps = parseReps(set.reps);
      const place = `${exerciseDisplayName(exercise, language)}, set ${setIndex + 1}`;
      if (reps === null) return { ok: false, error: `${place}: reps must be a whole number from 1 to ${MAX_REPS}.` };
      const kg = parseWeightKg(set.kg, unit);
      if (kg === null) return { ok: false, error: `${place}: weight must be from 0 to ${maxDisplay} ${unit}.` };
      sets.push({
        exercise_id: exercise.id,
        exercise: exercise.name,
        exercise_ja: exercise.name_ja,
        category: exercise.category,
        reps,
        weight_kg: kg,
      });
      count += 1;
    }
    if (count === 0)
      return { ok: false, error: `${exerciseDisplayName(exercise, language)}: add at least one set with reps.` };
  }

  if (sets.length === 0) return { ok: false, error: 'Pick an exercise and add at least one set with reps.' };
  return { ok: true, sets };
}
