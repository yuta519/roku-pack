import { categoryName, type Category } from '@/domain/categories';
import type { NewSet } from '@/domain/current-workout';
import type { Exercise, WorkoutCard } from '@/infra/api-client';

export type SuggestedExercise = {
  exercise_id: string;
  name: string;
  name_ja?: string;
  category: Category;
  sets: number;
  reps: number;
  weight_kg: number;
};

export type WorkoutSuggestion = {
  id: string;
  title: string;
  focusLabel: string;
  categories: Category[];
  mode: 'starter' | 'personalized';
  reason: string;
  exercises: SuggestedExercise[];
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const PRIMARY_CATEGORIES: Category[] = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core'];

type StarterTemplate = {
  id: string;
  title: string;
  focusLabel: string;
  categories: Category[];
  reason: string;
  exercises: SuggestedExercise[];
};

const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: 'starter-push',
    title: 'Push Starter',
    focusLabel: 'Chest · Shoulders · Arms',
    categories: ['chest', 'shoulders', 'arms'],
    reason: 'Balanced starter push session',
    exercises: [
      { exercise_id: 'starter-bench-press', name: 'Bench Press', category: 'chest', sets: 3, reps: 8, weight_kg: 40 },
      { exercise_id: 'starter-overhead-press', name: 'Overhead Press', category: 'shoulders', sets: 3, reps: 8, weight_kg: 25 },
      { exercise_id: 'starter-tricep-pushdown', name: 'Tricep Pushdown', category: 'arms', sets: 3, reps: 12, weight_kg: 20 },
    ],
  },
  {
    id: 'starter-pull',
    title: 'Pull Starter',
    focusLabel: 'Back · Arms',
    categories: ['back', 'arms'],
    reason: 'Balanced starter pull session',
    exercises: [
      { exercise_id: 'starter-lat-pulldown', name: 'Lat Pulldown', category: 'back', sets: 3, reps: 10, weight_kg: 40 },
      { exercise_id: 'starter-seated-row', name: 'Seated Cable Row', category: 'back', sets: 3, reps: 10, weight_kg: 35 },
      { exercise_id: 'starter-bicep-curl', name: 'Dumbbell Curl', category: 'arms', sets: 3, reps: 12, weight_kg: 10 },
    ],
  },
  {
    id: 'starter-legs',
    title: 'Legs & Core Starter',
    focusLabel: 'Legs · Core',
    categories: ['legs', 'core'],
    reason: 'Balanced lower-body starter session',
    exercises: [
      { exercise_id: 'starter-goblet-squat', name: 'Goblet Squat', category: 'legs', sets: 3, reps: 10, weight_kg: 16 },
      { exercise_id: 'starter-romanian-deadlift', name: 'Romanian Deadlift', category: 'legs', sets: 3, reps: 10, weight_kg: 40 },
      { exercise_id: 'starter-plank', name: 'Plank', category: 'core', sets: 3, reps: 1, weight_kg: 0 },
    ],
  },
];

const FALLBACK_BY_CATEGORY: Record<Category, SuggestedExercise[]> = {
  chest: [
    { exercise_id: 'starter-bench-press', name: 'Bench Press', category: 'chest', sets: 3, reps: 8, weight_kg: 40 },
    { exercise_id: 'starter-incline-db-press', name: 'Incline Dumbbell Press', category: 'chest', sets: 3, reps: 10, weight_kg: 16 },
    { exercise_id: 'starter-push-up', name: 'Push-up', category: 'chest', sets: 3, reps: 12, weight_kg: 0 },
  ],
  back: [
    { exercise_id: 'starter-lat-pulldown', name: 'Lat Pulldown', category: 'back', sets: 3, reps: 10, weight_kg: 40 },
    { exercise_id: 'starter-seated-row', name: 'Seated Cable Row', category: 'back', sets: 3, reps: 10, weight_kg: 35 },
    { exercise_id: 'starter-face-pull', name: 'Face Pull', category: 'back', sets: 3, reps: 12, weight_kg: 15 },
  ],
  legs: [
    { exercise_id: 'starter-goblet-squat', name: 'Goblet Squat', category: 'legs', sets: 3, reps: 10, weight_kg: 16 },
    { exercise_id: 'starter-romanian-deadlift', name: 'Romanian Deadlift', category: 'legs', sets: 3, reps: 10, weight_kg: 40 },
    { exercise_id: 'starter-lunge', name: 'Walking Lunge', category: 'legs', sets: 3, reps: 10, weight_kg: 10 },
  ],
  shoulders: [
    { exercise_id: 'starter-overhead-press', name: 'Overhead Press', category: 'shoulders', sets: 3, reps: 8, weight_kg: 25 },
    { exercise_id: 'starter-lateral-raise', name: 'Lateral Raise', category: 'shoulders', sets: 3, reps: 12, weight_kg: 6 },
    { exercise_id: 'starter-rear-delt-fly', name: 'Rear Delt Fly', category: 'shoulders', sets: 3, reps: 12, weight_kg: 6 },
  ],
  arms: [
    { exercise_id: 'starter-bicep-curl', name: 'Dumbbell Curl', category: 'arms', sets: 3, reps: 12, weight_kg: 10 },
    { exercise_id: 'starter-tricep-pushdown', name: 'Tricep Pushdown', category: 'arms', sets: 3, reps: 12, weight_kg: 20 },
    { exercise_id: 'starter-hammer-curl', name: 'Hammer Curl', category: 'arms', sets: 3, reps: 12, weight_kg: 10 },
  ],
  core: [
    { exercise_id: 'starter-plank', name: 'Plank', category: 'core', sets: 3, reps: 1, weight_kg: 0 },
    { exercise_id: 'starter-dead-bug', name: 'Dead Bug', category: 'core', sets: 3, reps: 10, weight_kg: 0 },
    { exercise_id: 'starter-hanging-knee-raise', name: 'Hanging Knee Raise', category: 'core', sets: 3, reps: 10, weight_kg: 0 },
  ],
  cardio: [
    { exercise_id: 'starter-treadmill', name: 'Treadmill Run', category: 'cardio', sets: 1, reps: 1, weight_kg: 0 },
  ],
  other: [
    { exercise_id: 'starter-stretch', name: 'Mobility Flow', category: 'other', sets: 1, reps: 1, weight_kg: 0 },
  ],
};

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function localDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toNewSets(suggestion: WorkoutSuggestion): NewSet[] {
  const out: NewSet[] = [];
  for (const ex of suggestion.exercises) {
    const count = Math.max(1, Math.floor(ex.sets));
    for (let i = 0; i < count; i += 1) {
      out.push({
        exercise_id: ex.exercise_id,
        exercise: ex.name,
        ...(ex.name_ja ? { exercise_ja: ex.name_ja } : {}),
        category: ex.category,
        reps: ex.reps,
        weight_kg: ex.weight_kg,
      });
    }
  }
  return out;
}

function buildStarterSuggestions(catalog: Exercise[], dateKey: string): WorkoutSuggestion[] {
  const offset = hashString(dateKey) % STARTER_TEMPLATES.length;
  const rotated = [
    ...STARTER_TEMPLATES.slice(offset),
    ...STARTER_TEMPLATES.slice(0, offset),
  ];
  const byCategory = new Map<string, Exercise[]>();
  for (const ex of catalog) {
    const list = byCategory.get(ex.category) ?? [];
    list.push(ex);
    byCategory.set(ex.category, list);
  }

  return rotated.map((tpl) => {
    const usedIds = new Set<string>();
    const exercises = tpl.exercises.map((fallback) => {
      const candidates = (byCategory.get(fallback.category) ?? []).filter((e) => !usedIds.has(e.id));
      if (candidates.length === 0) return fallback;
      const pick = candidates[0];
      usedIds.add(pick.id);
      return {
        exercise_id: pick.id,
        name: pick.name,
        ...(pick.name_ja ? { name_ja: pick.name_ja } : {}),
        category: fallback.category,
        sets: fallback.sets,
        reps: fallback.reps,
        weight_kg: fallback.weight_kg,
      };
    });
    return {
      id: tpl.id,
      title: tpl.title,
      focusLabel: tpl.focusLabel,
      categories: tpl.categories,
      mode: 'starter',
      reason: tpl.reason,
      exercises,
    };
  });
}

function formatDaysAgo(days: number): string {
  if (days <= 0) return 'Trained earlier today';
  if (days === 1) return 'Last trained 1 day ago';
  return `Last trained ${days} days ago`;
}

// Pure deterministic engine returning 3 ready-to-start workout suggestions for today.
// Handles both cold start (no history) and personalized rotation away from recently trained categories.
export function suggestWorkouts(
  history: WorkoutCard[],
  catalog: Exercise[],
  aliases: Record<string, string> = {},
  dateKey: string = localDateKey(),
): WorkoutSuggestion[] {
  if (history.length === 0) {
    return buildStarterSuggestions(catalog, dateKey);
  }

  const catalogById = new Map(catalog.map((e) => [e.id, e]));
  const lastTrainedByCategory = new Map<Category, number>();
  const freqByExercise = new Map<string, number>();
  const lastSetByExercise = new Map<string, { reps: number; weight_kg: number; ts: number }>();

  let latestTs = 0;
  for (const card of history) {
    const ts = Date.parse(card.started_at);
    const validTs = Number.isFinite(ts) ? ts : 0;
    if (validTs > latestTs) latestTs = validTs;
    for (const set of card.sets) {
      const cat = set.category as Category;
      if (PRIMARY_CATEGORIES.includes(cat)) {
        const prev = lastTrainedByCategory.get(cat);
        if (prev === undefined || validTs > prev) {
          lastTrainedByCategory.set(cat, validTs);
        }
      }
      const canonicalId = aliases[set.exercise_id] ?? set.exercise_id;
      freqByExercise.set(canonicalId, (freqByExercise.get(canonicalId) ?? 0) + 1);
      const prevSet = lastSetByExercise.get(canonicalId);
      if (!prevSet || validTs >= prevSet.ts) {
        lastSetByExercise.set(canonicalId, { reps: set.reps, weight_kg: set.weight_kg, ts: validTs });
      }
    }
  }

  const refNow = latestTs > 0 ? Math.max(latestTs, Date.parse(`${dateKey}T12:00:00.000Z`) || latestTs) : Date.now();
  const seed = hashString(dateKey);

  const rankedCategories = PRIMARY_CATEGORIES.map((category, idx) => {
    const lastTs = lastTrainedByCategory.get(category);
    const neverTrained = lastTs === undefined;
    const daysSince = neverTrained ? Number.POSITIVE_INFINITY : Math.max(0, Math.floor((refNow - lastTs) / MS_PER_DAY));
    const tie = hashString(`${dateKey}:${category}:${idx}`) ^ seed;
    return { category, neverTrained, daysSince, tie };
  }).sort((a, b) => {
    if (a.neverTrained !== b.neverTrained) return a.neverTrained ? -1 : 1;
    if (b.daysSince !== a.daysSince) return b.daysSince - a.daysSince;
    return a.tie - b.tie;
  });

  const top3 = rankedCategories.slice(0, 3);

  return top3.map((entry) => {
    const { category, neverTrained, daysSince } = entry;
    const label = categoryName(category);
    const inCategory = catalog
      .filter((e) => e.category === category)
      .sort((a, b) => (freqByExercise.get(b.id) ?? 0) - (freqByExercise.get(a.id) ?? 0) || a.name.localeCompare(b.name));

    const chosen: SuggestedExercise[] = [];
    for (const ex of inCategory.slice(0, 3)) {
      const prior = lastSetByExercise.get(ex.id);
      chosen.push({
        exercise_id: ex.id,
        name: ex.name,
        ...(ex.name_ja ? { name_ja: ex.name_ja } : {}),
        category,
        sets: 3,
        reps: prior && prior.reps > 0 ? prior.reps : 10,
        weight_kg: prior && Number.isFinite(prior.weight_kg) ? prior.weight_kg : 0,
      });
    }

    if (chosen.length < 3) {
      const usedNames = new Set(chosen.map((c) => c.name.toLowerCase()));
      for (const fallback of FALLBACK_BY_CATEGORY[category]) {
        if (chosen.length >= 3) break;
        if (usedNames.has(fallback.name.toLowerCase())) continue;
        const matched = catalogById.get(fallback.exercise_id);
        chosen.push(
          matched
            ? {
                exercise_id: matched.id,
                name: matched.name,
                ...(matched.name_ja ? { name_ja: matched.name_ja } : {}),
                category,
                sets: fallback.sets,
                reps: fallback.reps,
                weight_kg: fallback.weight_kg,
              }
            : fallback,
        );
      }
    }

    return {
      id: `personalized-${category}-${dateKey}`,
      title: `${label} Focus`,
      focusLabel: label,
      categories: [category],
      mode: 'personalized',
      reason: neverTrained ? 'Fresh — not trained yet' : formatDaysAgo(daysSince),
      exercises: chosen,
    };
  });
}
