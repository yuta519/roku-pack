import { randomUUID } from 'expo-crypto';
import { WORKOUT_LIMITS } from '@/domain/limits';
import { localDate, localTimestamp } from '@/domain/time';
import type { Workout } from '@/infra/api-client';

// A set added from the form; the exercise's name and category are kept for showing it.
export type NewSet = {
  exercise_id: string;
  exercise: string;
  exercise_ja?: string;
  category: string;
  reps: number;
  weight_kg: number;
};
// One item per Save.
export type WorkoutItem =
  | { id: string; kind: 'voice'; text: string; created_at: string }
  | { id: string; kind: 'sets'; sets: NewSet[]; created_at: string };
// The Workout in progress, kept on the phone until Finish.
export type OpenWorkout = { id: string; started_at: string; date: string; items: WorkoutItem[] };

export type Added = { ok: true; workout: OpenWorkout } | { ok: false; error: string };
export type Finished =
  | { ok: true; workout: Workout; exercises: Record<string, { name: string; name_ja?: string; category: string }> }
  | { ok: false; error: string };

const MAX_MS = WORKOUT_LIMITS.hours * 60 * 60 * 1000;

export const startWorkout = (now: Date, id: string = randomUUID()): OpenWorkout => ({
  id,
  started_at: localTimestamp(now),
  date: localDate(now),
  items: [],
});

const countSets = (w: OpenWorkout) => w.items.reduce((n, item) => n + (item.kind === 'sets' ? item.sets.length : 0), 0);

export function addVoiceNote(w: OpenWorkout, text: string, now: Date): Added {
  return addVoiceNotes(w, [text], now);
}

// One line, one item: each line becomes its own voice note, never merged into one note.
// All lines are added together or none are.
export function addVoiceNotes(w: OpenWorkout, texts: string[], now: Date): Added {
  const lines = texts.map((text) => text.trim()).filter(Boolean);
  if (lines.length === 0) return { ok: false, error: 'Nothing to save.' };
  if (lines.some((text) => text.length > WORKOUT_LIMITS.voiceNoteChars)) {
    return { ok: false, error: 'Too long to save. Please shorten it.' };
  }
  if (w.items.filter((i) => i.kind === 'voice').length + lines.length > WORKOUT_LIMITS.voiceNotes) {
    return { ok: false, error: `Too many voice notes: at most ${WORKOUT_LIMITS.voiceNotes} in one workout.` };
  }
  const created_at = localTimestamp(now);
  const items = lines.map((text) => ({ id: randomUUID(), kind: 'voice' as const, text, created_at }));
  return { ok: true, workout: { ...w, items: [...w.items, ...items] } };
}

export function addSets(w: OpenWorkout, sets: NewSet[], now: Date): Added {
  if (sets.length === 0) return { ok: false, error: 'Nothing to save.' };
  if (countSets(w) + sets.length > WORKOUT_LIMITS.sets)
    return { ok: false, error: `Too many sets: at most ${WORKOUT_LIMITS.sets} in one workout.` };
  return {
    ok: true,
    workout: { ...w, items: [...w.items, { id: randomUUID(), kind: 'sets', sets, created_at: localTimestamp(now) }] },
  };
}

export const removeItem = (w: OpenWorkout, itemId: string): OpenWorkout => ({
  ...w,
  items: w.items.filter((i) => i.id !== itemId),
});

export function duplicateItem(w: OpenWorkout, itemId: string, now: Date): Added {
  const item = w.items.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: 'Nothing to repeat.' };
  if (item.kind === 'voice') return addVoiceNote(w, item.text, now);
  return addSets(
    w,
    item.sets.map((s) => ({ ...s })),
    now,
  );
}

export const minutesSince = (w: OpenWorkout, nowMs: number) =>
  Math.max(0, Math.floor((nowMs - Date.parse(w.started_at)) / 60_000));

// Started more than 12 hours ago: Log asks "Finish or discard?".
export const isStale = (w: OpenWorkout, nowMs: number) => nowMs - Date.parse(w.started_at) > MAX_MS;

// The Workout to send. A stale one ends at its last item, so it stays within 12 hours.
export function finishWorkout(w: OpenWorkout, nowMs: number): Finished {
  if (w.items.length === 0) return { ok: false, error: 'Add a voice note or a set first.' };
  const startMs = Date.parse(w.started_at);
  const lastItemMs = Math.max(...w.items.map((i) => Date.parse(i.created_at)));
  const endMs = Math.min(Math.max(isStale(w, nowMs) ? lastItemMs : nowMs, startMs), startMs + MAX_MS);

  const exercises: Record<string, { name: string; name_ja?: string; category: string }> = {};
  const sets = w.items
    .flatMap((item) => (item.kind === 'sets' ? item.sets : []))
    .map((s, index) => {
      exercises[s.exercise_id] = { name: s.exercise, name_ja: s.exercise_ja, category: s.category };
      return { exercise_id: s.exercise_id, position: index + 1, reps: s.reps, weight_kg: s.weight_kg };
    });
  // A note added while recovering a stale Workout is stamped now; keep it inside the Workout it belongs to.
  const voice_notes = w.items.flatMap((item) =>
    item.kind === 'voice'
      ? [{ text: item.text, created_at: localTimestamp(new Date(Math.min(Date.parse(item.created_at), endMs))) }]
      : [],
  );
  return {
    ok: true,
    workout: {
      id: w.id,
      date: w.date,
      started_at: w.started_at,
      finished_at: localTimestamp(new Date(endMs)),
      sets,
      voice_notes,
    },
    exercises,
  };
}
