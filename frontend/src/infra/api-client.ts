import type { Category } from '@/domain/categories';

// Calls to the Roku Pack Apps Script web app (backend/Code.js).

export type Exercise = { id: string; category: Category; name: string; name_ja?: string };
// A set as sent: position is its order in the whole Workout (1..N).
export type WorkoutSet = { exercise_id: string; position: number; reps: number; weight_kg: number };
export type VoiceNote = { text: string; created_at: string };
// A finished Workout, as sent with saveWorkout.
export type Workout = { id: string; date: string; started_at: string; finished_at: string; sets: WorkoutSet[]; voice_notes: VoiceNote[] };

// A Workout as History and Activity show it: each set with its exercise's name and category.
export type CardSet = WorkoutSet & { exercise: string; exercise_ja?: string; category: string };
export type WorkoutCard = Omit<Workout, 'sets'> & { sets: CardSet[] };
export type History = { workouts: WorkoutCard[] };
export type FeedItem = WorkoutCard & { author: string; isYou: boolean };
export type FeedPage = { items: FeedItem[]; nextCursor: string | null };

// The script refused the sign-in (missing, invalid or expired token).
export class AuthError extends Error {}
// Signed in, but not on the friends list.
export class NotMemberError extends Error {}
export class ApiError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export type WhoAmI = { displayName: string; sessionToken?: string; sessionExpiresAt?: number };

// Each call can take a token snapshot, so a request started for one account is sent with that account's token.
export type ApiClient = {
  whoami(idToken?: string): Promise<WhoAmI>;
  exercises(idToken?: string): Promise<Exercise[]>;
  // The canonical exercise: the existing one with the same name in the category, or this one.
  addExercise(exercise: Exercise, idToken?: string): Promise<Exercise>;
  saveWorkout(workout: Workout, idToken?: string): Promise<void>;
  convertVoiceNotes(workoutId: string, idToken?: string): Promise<{ converted: number }>;
  deleteWorkout(workoutId: string, idToken?: string): Promise<void>;
  updateWorkoutSets(workoutId: string, sets: WorkoutSet[], idToken?: string): Promise<void>;
  history(idToken?: string): Promise<History>;
  feed(cursor?: string | null, idToken?: string): Promise<FeedPage>;
};

// The script refuses these for good: sending the same item again will never work.
export const isPermanentRejection = (error: unknown) =>
  error instanceof ApiError && (error.code === 'bad_request' || error.code === 'conflict');

export function createApiClient(options: {
  url: string;
  getIdToken: () => string | null;
  // Looks up the global fetch at call time, not when the client is made.
  fetchFn?: typeof fetch;
}): ApiClient {
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));

  async function call(action: string, extra: Record<string, unknown>, tokenSnapshot?: string): Promise<any> {
    if (!options.url) throw new ApiError('not_configured');
    const idToken = tokenSnapshot ?? options.getIdToken();
    if (!idToken) throw new AuthError('No ID token');
    // text/plain is a "simple" request, so the browser sends no CORS preflight; Apps Script answers
    // through a redirect, which fetch follows.
    const res = await fetchFn(options.url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, idToken, ...extra }),
    });
    if (!res.ok) throw new ApiError(`http_${res.status}`);
    let data: any;
    try {
      data = await res.json();
    } catch {
      throw new ApiError('bad_response');
    }
    if (!data || typeof data !== 'object' || typeof data.ok !== 'boolean') throw new ApiError('bad_response');
    if (data.ok) return data;
    if (data.error === 'unauthenticated') throw new AuthError(data.error);
    if (data.error === 'not_member') throw new NotMemberError(data.error);
    throw new ApiError(typeof data.error === 'string' ? data.error : 'unknown');
  }

  return {
    async whoami(idToken) {
      const data = await call('whoami', {}, idToken);
      const res: WhoAmI = { displayName: String(data.displayName) };
      if (typeof data.sessionToken === 'string' && typeof data.sessionExpiresAt === 'number') {
        res.sessionToken = data.sessionToken;
        res.sessionExpiresAt = data.sessionExpiresAt;
      }
      return res;
    },
    async exercises(idToken) {
      const data = await call('exercises', {}, idToken);
      return data.exercises ?? [];
    },
    async addExercise(exercise, idToken) {
      const data = await call('addExercise', { exercise }, idToken);
      if (!data.exercise || typeof data.exercise.id !== 'string') throw new ApiError('bad_response');
      return data.exercise;
    },
    async saveWorkout(workout, idToken) {
      await call('saveWorkout', { workout }, idToken);
    },
    async convertVoiceNotes(workoutId, idToken) {
      const data = await call('convertVoiceNotes', { workoutId }, idToken);
      return { converted: typeof data.converted === 'number' ? data.converted : 0 };
    },
    async deleteWorkout(workoutId, idToken) {
      await call('deleteWorkout', { workoutId }, idToken);
    },
    async updateWorkoutSets(workoutId, sets, idToken) {
      await call('updateWorkoutSets', { workoutId, sets }, idToken);
    },
    async history(idToken) {
      const data = await call('history', {}, idToken);
      return { workouts: data.workouts ?? [] };
    },
    async feed(cursor, idToken) {
      const data = await call('feed', cursor ? { cursor } : {}, idToken);
      return { items: data.items ?? [], nextCursor: data.nextCursor ?? null };
    },
  };
}
