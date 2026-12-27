import { toDisplayWeight, type WeightUnit } from '@/domain/weight-unit';
import type { WorkoutCard } from '@/infra/api-client';

export type PastSet = { set: number; reps: number; weight_kg: number };
export type LastTime = { date: string; sets: PastSet[] };

// Per exercise id, the sets of the most recent Workout with it. The set number is the set's place among that
// exercise's sets in the Workout. `aliases` maps exercise ids made on the phone to the canonical ones.
export function findLastTime(cards: WorkoutCard[], aliases: Record<string, string> = {}): Map<string, LastTime> {
  const newest = new Map<string, LastTime & { startedMs: number }>();
  for (const card of cards) {
    const startedMs = Date.parse(card.started_at) || 0;
    const setsById = new Map<string, PastSet[]>();
    for (const s of [...card.sets].sort((a, b) => a.position - b.position)) {
      const id = aliases[s.exercise_id] ?? s.exercise_id;
      const list = setsById.get(id) ?? [];
      list.push({ set: list.length + 1, reps: s.reps, weight_kg: s.weight_kg });
      setsById.set(id, list);
    }
    for (const [id, sets] of setsById) {
      const known = newest.get(id);
      if (!known || startedMs > known.startedMs) newest.set(id, { date: card.date, sets, startedMs });
    }
  }
  return new Map([...newest].map(([id, { date, sets }]) => [id, { date, sets }]));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "2026-12-08" → "Dec 8".
export function formatShortDate(date: string): string {
  const [, month, day] = date.split('-').map(Number);
  return `${MONTHS[month - 1]} ${day}`;
}

// The Last column: the set with this number.
export const lastSetNumbered = (lastTime: LastTime, setNumber: number) =>
  lastTime.sets.find((s) => s.set === setNumber);

// With the unit, "60 kg × 10", or "BW × 10" for bodyweight.
export const formatPastSet = (set: PastSet, unit: WeightUnit = 'kg') =>
  set.weight_kg === 0 ? `BW × ${set.reps}` : `${toDisplayWeight(set.weight_kg, unit)} ${unit} × ${set.reps}`;
export const formatLastSets = (sets: PastSet[], unit: WeightUnit = 'kg') =>
  sets.map((s) => formatPastSet(s, unit)).join(', ');
