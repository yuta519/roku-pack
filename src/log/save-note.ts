import { WORKOUT_LIMITS } from '../limits';

export type NoteToSave = { rawText: string };

// Resolves true once the note is added to the open Workout on the phone.
export type SaveNote = (note: NoteToSave) => Promise<boolean>;

// What Log asks of an editor before Finish: is something typed but not added, and add it now.
export type DraftHandle = { hasDraft(): boolean; submit(): Promise<boolean> };

export const MAX_NOTE_LENGTH = WORKOUT_LIMITS.voiceNoteChars;
