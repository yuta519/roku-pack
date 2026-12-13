import type { Entry } from './entry';
import type { SheetSetRow } from './sheets-client';

export type PastSet = { set: number; reps: number; weight_kg: number };
export type LastTime = { date: string; sets: PastSet[] };

// Names match when trimmed and in any case.
export const lastTimeKey = (exerciseName: string) => exerciseName.trim().toLowerCase();

// The most recent form entry for each exercise, from the sheet (sets joined to workouts for the date)
// and from entries still waiting in the outbox.
export function findLastTime(sheetWorkouts: Entry[], sheetSets: SheetSetRow[], waiting: Entry[]): Map<string, LastTime> {
  const workoutsById = new Map(sheetWorkouts.map((w) => [w.id, w]));
  // Sets per entry, in the order saved. Sets with no workouts row were not fully saved; the outbox still has them.
  const entries = new Map<string, { date: string; createdAt: number; sets: { exercise: string; set: PastSet }[] }>();
  for (const row of sheetSets) {
    const workout = workoutsById.get(row.entry_id);
    if (!workout) continue;
    const entry = entries.get(row.entry_id) ?? { date: workout.date, createdAt: Date.parse(workout.created_at), sets: [] };
    entry.sets.push({ exercise: row.exercise, set: { set: row.set, reps: row.reps, weight_kg: row.weight_kg } });
    entries.set(row.entry_id, entry);
  }
  for (const entry of waiting) {
    if (!entry.sets?.length) continue;
    entries.set(entry.id, {
      date: entry.date,
      createdAt: Date.parse(entry.created_at),
      sets: entry.sets.map((s) => ({ exercise: s.exercise, set: { set: s.set, reps: s.reps, weight_kg: s.weight_kg } })),
    });
  }

  const lastTime = new Map<string, LastTime & { createdAt: number }>();
  for (const entry of entries.values()) {
    const setsByName = new Map<string, PastSet[]>();
    for (const { exercise, set } of entry.sets) {
      const key = lastTimeKey(exercise);
      setsByName.set(key, [...(setsByName.get(key) ?? []), set]);
    }
    for (const [key, saved] of setsByName) {
      // By the stored set number, so rows sorted in the sheet still map set 1 to 1. Same-name cards in one entry
      // merge; sets with the same number keep the order they were saved in (the sort is stable).
      const sets = [...saved].sort((a, b) => a.set - b.set);
      const known = lastTime.get(key);
      if (!known || entry.createdAt > known.createdAt) lastTime.set(key, { date: entry.date, sets, createdAt: entry.createdAt });
    }
  }
  return new Map([...lastTime].map(([key, { date, sets }]) => [key, { date, sets }]));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "2026-12-08" → "Dec 8".
export function formatShortDate(date: string): string {
  const [, month, day] = date.split('-').map(Number);
  return `${MONTHS[month - 1]} ${day}`;
}

// The Last column: the first set saved with this number.
export const lastSetNumbered = (lastTime: LastTime, setNumber: number) => lastTime.sets.find((s) => s.set === setNumber);

// With the unit, "60 kg × 10", so it cannot be confused with History's "10×60kg".
export const formatPastSet = (set: PastSet) => `${set.weight_kg} kg × ${set.reps}`;
export const formatLastSets = (sets: PastSet[]) => sets.map(formatPastSet).join(', ');
