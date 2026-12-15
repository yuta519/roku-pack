import { WORKOUT_LIMITS } from '../limits';

export type NoteToSave = { rawText: string };

// Resolves true once the note is added to the open Workout on the phone.
export type SaveNote = (note: NoteToSave) => Promise<boolean>;

export const MAX_NOTE_LENGTH = WORKOUT_LIMITS.voiceNoteChars;
