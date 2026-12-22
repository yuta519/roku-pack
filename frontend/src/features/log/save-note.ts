import { WORKOUT_LIMITS } from '@/domain/limits';

// One entry per line: each becomes its own item in the Workout, never merged.
export type NoteToSave = { rawTexts: string[] };

// Resolves true once the note is added to the open Workout on the phone.
export type SaveNote = (note: NoteToSave) => Promise<boolean>;

// What Log asks of an editor before Finish: is something typed but not added, and add it now.
// listening: speech is still being turned into text.
export type DraftHandle = { hasDraft(): boolean; submit(): Promise<boolean>; listening?(): boolean };

export const MAX_NOTE_LENGTH = WORKOUT_LIMITS.voiceNoteChars;
