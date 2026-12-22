// The backend's limits (backend/Code.js LIMITS, checked by a test), so nothing is refused after it is queued.
export const WORKOUT_LIMITS = {
  hours: 12,
  sets: 100,
  voiceNotes: 20,
  voiceNoteChars: 2000,
  reps: 1000,
  kg: 1000,
  exerciseNameChars: 60,
};
