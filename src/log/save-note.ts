import type { SetRow } from '../entry';

export type NoteToSave = { rawText: string; sets?: SetRow[] };

// Resolves true once the note is stored on the phone (it is sent afterwards).
export type SaveNote = (note: NoteToSave) => Promise<boolean>;
