import type { SetRow } from '../entry';

export type NoteToSave = { rawText: string; sets?: SetRow[] };

// Resolves true once the note is stored on the phone (it is sent afterwards).
export type SaveNote = (note: NoteToSave) => Promise<boolean>;

// Well under the Sheets limit of 50,000 characters per cell; a longer note would block the queue.
export const MAX_NOTE_LENGTH = 5000;

export const noteLengthError = (rawText: string): string | null =>
  rawText.length > MAX_NOTE_LENGTH ? 'Too long to save. Please shorten it.' : null;
