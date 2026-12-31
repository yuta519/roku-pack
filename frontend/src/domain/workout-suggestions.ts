import type { Category } from '@/domain/categories';
import {
  type ExerciseCoachingResult,
  evaluateExerciseProgression,
  type RepRangeMap,
  resolveRepRange,
} from '@/domain/coaching';
import type { WorkoutItem } from '@/domain/current-workout';
import type { WeightUnit } from '@/domain/weight-unit';
import type { Exercise, WorkoutCard } from '@/infra/api-client';

export const SUGGESTION_CATEGORIES: readonly Category[] = [
  'chest',
  'back',
  'legs',
  'shoulders',
  'arms',
  'core',
  'cardio',
];

const SUGGESTION_CATEGORY_SET = new Set<string>(SUGGESTION_CATEGORIES);

const SIMILAR_EXERCISE_ORDER: Record<Category, string[]> = {
  chest: [
    'bench press',
    'incline bench press',
    'dumbbell press',
    'incline dumbbell press',
    'chest press machine',
    'dip',
    'cable fly',
    'dumbbell fly',
    'incline dumbbell fly',
    'pec fly',
    'push-up',
  ],
  back: ['deadlift', 'barbell row', 'seated cable row', 'dumbbell row', 'pull-up', 'lat pulldown', 'face pull'],
  legs: ['squat', 'leg press', 'bulgarian split squat', 'romanian deadlift', 'leg extension', 'leg curl', 'calf raise'],
  shoulders: ['overhead press', 'dumbbell shoulder press', 'lateral raise', 'rear delt fly'],
  arms: ['barbell curl', 'dumbbell curl', 'hammer curl', 'triceps pushdown', 'skull crusher'],
  core: ['ab wheel rollout', 'hanging leg raise', 'plank', 'crunch'],
  cardio: ['running', 'cycling', 'rowing', 'stair climber'],
  other: [],
};

const FALLBACK_SIMILARITY_RANK = 10_000;

export function detectActiveCategory(items: WorkoutItem[]): Category | null {
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i];
    if (item.kind !== 'sets') continue;
    for (let j = item.sets.length - 1; j >= 0; j -= 1) {
      const cat = item.sets[j].category;
      if (SUGGESTION_CATEGORY_SET.has(cat)) {
        return cat as Category;
      }
    }
  }
  return null;
}

export function completedExerciseIdsFromWorkout(
  items: WorkoutItem[],
  aliases: Record<string, string> = {},
): Set<string> {
  const completed = new Set<string>();
  for (const item of items) {
    if (item.kind !== 'sets') continue;
    for (const set of item.sets) {
      completed.add(aliases[set.exercise_id] ?? set.exercise_id);
    }
  }
  return completed;
}

export function suggestNextExercises(opts: {
  category: Category;
  catalog: Exercise[];
  history: WorkoutCard[];
  completedIds: Set<string>;
  skippedIds: Set<string>;
  aliases?: Record<string, string>;
  limit?: number;
}): Exercise[] {
  const { category, catalog, history, completedIds, skippedIds, aliases = {}, limit = 3 } = opts;
  const canonicalId = (id: string) => aliases[id] ?? id;

  // Count distinct sessions in history where each canonical exercise was performed.
  const sessionCounts = new Map<string, number>();
  for (const card of history) {
    const seenInCard = new Set<string>();
    for (const set of card.sets) {
      seenInCard.add(canonicalId(set.exercise_id));
    }
    for (const id of seenInCard) {
      sessionCounts.set(id, (sessionCounts.get(id) ?? 0) + 1);
    }
  }

  // Deduplicate catalog by canonical ID, keeping the canonical entry when present.
  const byCanonical = new Map<string, Exercise>();
  for (const ex of catalog) {
    if (ex.category !== category) continue;
    const cid = canonicalId(ex.id);
    if (completedIds.has(cid) || skippedIds.has(cid)) continue;
    const existing = byCanonical.get(cid);
    if (!existing || ex.id === cid) {
      byCanonical.set(cid, ex);
    }
  }

  const orderList = SIMILAR_EXERCISE_ORDER[category] ?? [];
  const rankMap = new Map(orderList.map((name, idx) => [name, idx]));

  const ranked = [...byCanonical.entries()].map(([cid, exercise]) => {
    const similarityRank = rankMap.get(exercise.name.trim().toLowerCase()) ?? FALLBACK_SIMILARITY_RANK;
    const historySessions = sessionCounts.get(cid) ?? 0;
    const score = similarityRank - Math.min(historySessions, 3) * 0.6;
    return { exercise, similarityRank, historySessions, score };
  });

  ranked.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    if (b.historySessions !== a.historySessions) return b.historySessions - a.historySessions;
    if (a.similarityRank !== b.similarityRank) return a.similarityRank - b.similarityRank;
    return a.exercise.name.localeCompare(b.exercise.name);
  });

  return ranked.slice(0, Math.max(0, limit)).map((entry) => entry.exercise);
}
export function coachingCueForExercise(opts: {
  exerciseId: string;
  history: WorkoutCard[];
  unit: WeightUnit;
  aliases?: Record<string, string>;
  repRanges?: RepRangeMap;
  nowMs?: number;
}): ExerciseCoachingResult | null {
  const { exerciseId, history, unit, aliases = {}, repRanges, nowMs } = opts;
  if (history.length === 0) return null;
  const range = resolveRepRange(exerciseId, repRanges, aliases);
  return evaluateExerciseProgression(history, exerciseId, {
    unit,
    aliases,
    targetMinReps: range.minReps,
    targetMaxReps: range.maxReps,
    nowMs,
  });
}
