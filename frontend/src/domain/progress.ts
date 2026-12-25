import type { CardSet, WorkoutCard } from '@/infra/api-client';
import { exerciseDisplayName } from '@/domain/exercises';
import type { SpeechLanguage } from '@/infra/speech';

export type ExerciseSession = {
  workoutId: string;
  date: string;
  startedAt: string;
  maxWeightKg: number;
  est1rmKg: number;
  sessionVolumeKg: number;
  setCount: number;
  isWeightPr: boolean;
};

export type ExercisePrs = {
  maxWeightKg: number;
  bestEst1rmKg: number;
  bestSessionVolumeKg: number;
};

export type ExerciseProgress = {
  exerciseId: string;
  name: string;
  nameJa?: string;
  category: string;
  sessions: ExerciseSession[];
  prs: ExercisePrs;
};

export type HistoryExerciseSummary = {
  exerciseId: string;
  name: string;
  nameJa?: string;
  displayName: string;
  category: string;
  sessionCount: number;
  bestWeightKg: number;
  lastDate: string;
};

const canonicalId = (id: string, aliases: Record<string, string>) => aliases[id] ?? id;

const startedMs = (card: WorkoutCard) => Date.parse(card.started_at) || 0;

/** Epley estimated 1RM: weight * (1 + reps / 30) for reps > 1, else weight. */
export function estimate1rmKg(weightKg: number, reps: number): number {
  if (!Number.isFinite(weightKg) || !Number.isFinite(reps) || weightKg <= 0 || reps <= 0) return 0;
  return reps > 1 ? weightKg * (1 + reps / 30) : weightKg;
}

type InternalExerciseData = {
  exerciseId: string;
  name: string;
  nameJa?: string;
  category: string;
  sessions: ExerciseSession[];
  prs: ExercisePrs;
};

function buildProgressMap(cards: WorkoutCard[], aliases: Record<string, string> = {}): Map<string, InternalExerciseData> {
  const chronological = [...cards].sort((a, b) => startedMs(a) - startedMs(b));
  const map = new Map<string, InternalExerciseData>();

  for (const card of chronological) {
    const setsByExercise = new Map<string, CardSet[]>();
    for (const s of [...card.sets].sort((a, b) => a.position - b.position)) {
      const id = canonicalId(s.exercise_id, aliases);
      const list = setsByExercise.get(id) ?? [];
      list.push(s);
      setsByExercise.set(id, list);
    }

    for (const [id, sets] of setsByExercise) {
      const lastSet = sets[sets.length - 1];
      let entry = map.get(id);
      if (!entry) {
        entry = {
          exerciseId: id,
          name: lastSet.exercise,
          nameJa: lastSet.exercise_ja,
          category: lastSet.category,
          sessions: [],
          prs: { maxWeightKg: 0, bestEst1rmKg: 0, bestSessionVolumeKg: 0 },
        };
        map.set(id, entry);
      } else {
        // Keep the latest metadata in case the exercise was renamed or mapped.
        entry.name = lastSet.exercise;
        if (lastSet.exercise_ja) entry.nameJa = lastSet.exercise_ja;
        entry.category = lastSet.category;
      }

      const maxWeightKg = Math.max(...sets.map((s) => (Number.isFinite(s.weight_kg) ? s.weight_kg : 0)));
      const est1rmKg = Math.max(...sets.map((s) => estimate1rmKg(s.weight_kg, s.reps)));
      const sessionVolumeKg = sets.reduce((sum, s) => sum + (Number.isFinite(s.weight_kg) ? s.weight_kg : 0) * s.reps, 0);

      // Weight PR requires > 0 kg (ignoring bodyweight-only sets) and strictly greater than all earlier workouts.
      const isWeightPr = maxWeightKg > 0 && maxWeightKg > entry.prs.maxWeightKg;

      if (maxWeightKg > entry.prs.maxWeightKg) entry.prs.maxWeightKg = maxWeightKg;
      if (est1rmKg > entry.prs.bestEst1rmKg) entry.prs.bestEst1rmKg = est1rmKg;
      if (sessionVolumeKg > entry.prs.bestSessionVolumeKg) entry.prs.bestSessionVolumeKg = sessionVolumeKg;

      entry.sessions.push({
        workoutId: card.id,
        date: card.date,
        startedAt: card.started_at,
        maxWeightKg,
        est1rmKg,
        sessionVolumeKg,
        setCount: sets.length,
        isWeightPr,
      });
    }
  }

  return map;
}

/** Computes chronological progression and all-time PRs for one exercise (resolved through aliases). */
export function computeExerciseProgress(
  cards: WorkoutCard[],
  exerciseId: string,
  aliases: Record<string, string> = {},
): ExerciseProgress | null {
  const targetId = canonicalId(exerciseId, aliases);
  const entry = buildProgressMap(cards, aliases).get(targetId);
  if (!entry) return null;
  return {
    exerciseId: entry.exerciseId,
    name: entry.name,
    nameJa: entry.nameJa,
    category: entry.category,
    sessions: entry.sessions,
    prs: entry.prs,
  };
}

/** Lists all exercises present in workout history, resolved through aliases, sorted by session count then name. */
export function listHistoryExercises(
  cards: WorkoutCard[],
  language: SpeechLanguage = 'en-US',
  aliases: Record<string, string> = {},
): HistoryExerciseSummary[] {
  const map = buildProgressMap(cards, aliases);
  const summaries: HistoryExerciseSummary[] = [];
  for (const entry of map.values()) {
    const lastSession = entry.sessions[entry.sessions.length - 1];
    summaries.push({
      exerciseId: entry.exerciseId,
      name: entry.name,
      nameJa: entry.nameJa,
      displayName: exerciseDisplayName({ name: entry.name, name_ja: entry.nameJa }, language),
      category: entry.category,
      sessionCount: entry.sessions.length,
      bestWeightKg: entry.prs.maxWeightKg,
      lastDate: lastSession.date,
    });
  }
  return summaries.sort((a, b) => b.sessionCount - a.sessionCount || a.displayName.localeCompare(b.displayName));
}

/** Returns a map of workoutId -> Set of canonical exerciseIds that achieved a new weight PR in that workout. */
export function detectWeightPrs(cards: WorkoutCard[], aliases: Record<string, string> = {}): Map<string, Set<string>> {
  const map = buildProgressMap(cards, aliases);
  const prsByWorkout = new Map<string, Set<string>>();
  for (const entry of map.values()) {
    for (const session of entry.sessions) {
      if (!session.isWeightPr) continue;
      const set = prsByWorkout.get(session.workoutId) ?? new Set<string>();
      set.add(entry.exerciseId);
      prsByWorkout.set(session.workoutId, set);
    }
  }
  return prsByWorkout;
}
