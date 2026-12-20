import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef } from 'react';

import { CATEGORIES, type Category } from '../categories';
import { DEMO_MODE } from '../demo/demo-mode';
import { WORKOUT_LIMITS } from '../limits';
import { DEMO_KEY_PREFIX } from '../storage-keys';
import { emptyExercise, type FormExercise } from '../workout-form';
import { newLine, type VoiceLine } from './voice-lines';

// Unsaved editor drafts, kept on the phone so closing the app mid-workout does not lose them.
// Scoped to one account and one open Workout: another account, or a later Workout, never sees them.
export type DraftKind = 'voice' | 'form' | 'text';

export const draftStorageKey = (sub: string, workoutId: string, kind: DraftKind) =>
  `${DEMO_MODE ? DEMO_KEY_PREFIX : ''}roku-pack.draft.${sub}.${workoutId}.${kind}`;

export async function clearDrafts(sub: string, workoutId: string): Promise<void> {
  await Promise.all((['voice', 'form', 'text'] as DraftKind[]).map((kind) => AsyncStorage.removeItem(draftStorageKey(sub, workoutId, kind))));
}

// Restores a saved draft on mount (unless editing already started) and writes every later change.
// serialize returns null for an empty draft, which removes the key — so Add/Finish clearing the
// editor also clears the saved copy.
export function useDraftAutosave<T>(
  key: string | undefined,
  value: T,
  serialize: (value: T) => string | null,
  parse: (raw: string) => T | null,
  apply: (value: T) => void,
  edited: { current: boolean },
) {
  const loaded = useRef(false);
  const latest = useRef({ serialize, parse, apply, value });
  latest.current = { serialize, parse, apply, value };
  // Writes are chained so rapid typing cannot reorder them.
  const writes = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    loaded.current = false;
    if (!key) {
      loaded.current = true;
      return;
    }
    let live = true;
    AsyncStorage.getItem(key)
      .then((raw) => {
        if (!live) return;
        loaded.current = true;
        if (edited.current) {
          // Editing started before the saved draft loaded, so the save effect skipped
          // those changes; write the current draft now or it would never be saved.
          const current = latest.current.serialize(latest.current.value);
          writes.current = writes.current
            .then(() => (current === null ? AsyncStorage.removeItem(key) : AsyncStorage.setItem(key, current)))
            .catch(() => {});
        } else if (raw) {
          const restored = latest.current.parse(raw);
          if (restored) latest.current.apply(restored);
        }
      })
      .catch(() => {
        loaded.current = true;
      });
    return () => {
      live = false;
    };
    // The key can arrive after mount (the session restores after the editors render),
    // so load whenever it appears; a new account/Workout remounts the editors.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (!key || !loaded.current) return;
    const raw = latest.current.serialize(value);
    writes.current = writes.current.then(() => (raw === null ? AsyncStorage.removeItem(key) : AsyncStorage.setItem(key, raw))).catch(() => {});
  }, [key, value]);
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const shortString = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;

export const serializeVoiceDraft = (lines: VoiceLine[]): string | null =>
  lines.some((l) => l.text.trim()) ? JSON.stringify(lines.map((l) => l.text)) : null;

export function parseVoiceDraft(raw: string): VoiceLine[] | null {
  try {
    const texts: unknown = JSON.parse(raw);
    if (!Array.isArray(texts) || texts.length > WORKOUT_LIMITS.voiceNotes) return null;
    if (!texts.every((t) => shortString(t, WORKOUT_LIMITS.voiceNoteChars))) return null;
    const lines = (texts as string[]).map((text) => newLine(text));
    return lines.some((l) => l.text.trim()) ? lines : null;
  } catch {
    return null;
  }
}

export const serializeTextDraft = (text: string): string | null => (text.trim() ? text : null);

export const parseTextDraft = (raw: string): string | null =>
  raw.trim() && raw.length <= WORKOUT_LIMITS.voiceNoteChars ? raw : null;

export const serializeFormDraft = (exercises: FormExercise[]): string | null =>
  exercises.some((e) => e.exercise || e.sets.some((s) => s.reps.trim() || s.kg.trim()))
    ? JSON.stringify(exercises.map(({ category, exercise, sets }) => ({ category, exercise, sets })))
    : null;

export function parseFormDraft(raw: string): FormExercise[] | null {
  try {
    const cards: unknown = JSON.parse(raw);
    if (!Array.isArray(cards) || cards.length === 0 || cards.length > WORKOUT_LIMITS.sets) return null;
    const exercises: FormExercise[] = [];
    for (const card of cards) {
      if (!isRecord(card) || !Array.isArray(card.sets) || card.sets.length === 0 || card.sets.length > WORKOUT_LIMITS.sets) return null;
      const category = CATEGORIES.some((c) => c.id === card.category) ? (card.category as Category) : null;
      let exercise: FormExercise['exercise'] = null;
      if (card.exercise !== null) {
        if (!isRecord(card.exercise)) return null;
        const { id, name, name_ja, category: exerciseCategory } = card.exercise;
        if (!shortString(id, 100) || !shortString(name, WORKOUT_LIMITS.exerciseNameChars)) return null;
        if (name_ja !== undefined && !shortString(name_ja, WORKOUT_LIMITS.exerciseNameChars)) return null;
        if (!CATEGORIES.some((c) => c.id === exerciseCategory)) return null;
        exercise = { id, name, ...(name_ja ? { name_ja } : {}), category: exerciseCategory as Category };
      }
      const sets = [];
      for (const set of card.sets) {
        if (!isRecord(set) || !shortString(set.reps, 20) || !shortString(set.kg, 20)) return null;
        sets.push({ reps: set.reps, kg: set.kg });
      }
      // Fresh card ids: the counter restarts each launch, so restored ids could collide with new cards.
      exercises.push({ id: emptyExercise().id, category, exercise, sets });
    }
    return exercises;
  } catch {
    return null;
  }
}
