import type { Category } from '@/domain/categories';
import type { Exercise, WorkoutCard } from '@/infra/api-client';
import type { SpeechLanguage } from '@/infra/speech';

// As the backend stores names: trimmed, inner spaces collapsed.
export const normaliseName = (name: string) => name.trim().replace(/\s+/g, ' ');

// Names match ignoring case and spaces (as the backend dedupes).
const nameKey = (name: string) => name.replace(/\s+/g, '').toLowerCase();

// The name to show for the EN/日本語 switch: Japanese when set and the switch is on 日本語.
export const exerciseDisplayName = (exercise: { name: string; name_ja?: string }, language: SpeechLanguage): string =>
  language === 'ja-JP' && exercise.name_ja ? exercise.name_ja : exercise.name;

// Both names an exercise answers to (search and same-name checks match either).
export const exerciseNames = (exercise: Exercise): string[] => [exercise.name, ...(exercise.name_ja ? [exercise.name_ja] : [])];

export const findSameName = (catalog: Exercise[], category: Category, name: string) =>
  catalog.find((e) => e.category === category && exerciseNames(e).some((n) => nameKey(n) === nameKey(name)));

const matchesQuery = (exercise: Exercise, query: string) =>
  exerciseNames(exercise).some((n) => n.toLowerCase().includes(query));

// A category's exercises by name; the search matches any part of either name, in any case.
export function exercisesIn(catalog: Exercise[], category: Category, search: string): Exercise[] {
  const query = search.trim().toLowerCase();
  return catalog
    .filter((e) => e.category === category && matchesQuery(e, query))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Exercises across all categories matching EN or JA name, sorted by English name.
export function searchAllExercises(catalog: Exercise[], query: string): Exercise[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return catalog.filter((e) => matchesQuery(e, q)).sort((a, b) => a.name.localeCompare(b.name));
}

// Up to `limit` most-recently-used exercises from workout history, resolved through `aliases` and `catalog`.
export function recentExercises(
  history: WorkoutCard[],
  catalog: Exercise[],
  aliases: Record<string, string> = {},
  limit = 6,
): Exercise[] {
  if (limit <= 0 || history.length === 0 || catalog.length === 0) return [];
  const byId = new Map(catalog.map((e) => [e.id, e]));
  const sorted = [...history].sort((a, b) => (Date.parse(b.started_at) || 0) - (Date.parse(a.started_at) || 0));
  const seen = new Set<string>();
  const recent: Exercise[] = [];
  for (const card of sorted) {
    for (const set of [...card.sets].sort((a, b) => a.position - b.position)) {
      const id = aliases[set.exercise_id] ?? set.exercise_id;
      if (seen.has(id)) continue;
      const exercise = byId.get(id);
      if (!exercise) continue;
      seen.add(id);
      recent.push(exercise);
      if (recent.length >= limit) return recent;
    }
  }
  return recent;
}

// The loaded catalog with the exercises still waiting to be sent.
export const mergeCatalog = (loaded: Exercise[], waiting: Exercise[]) => [...loaded, ...waiting.filter((w) => !loaded.some((e) => e.id === w.id))];

// How "+ Add exercise" shows for a search: not at all (empty, or the name is listed), as the button when
// nothing matches, or as a small link below the matches.
export function addExerciseOffer(catalog: Exercise[], category: Category, search: string): 'none' | 'button' | 'link' {
  if (!search.trim() || findSameName(catalog, category, search)) return 'none';
  return exercisesIn(catalog, category, search).length === 0 ? 'button' : 'link';
}

// Letters to add, remove or change to turn a into b.
function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    previous = current;
  }
  return previous[b.length];
}

// "Did you mean …?": an exercise in the category whose name starts with the typed one, or is one or two letters
// off. Not one the typed name merely starts with ("Squat jump" is not "Squat"). Needs at least 3 letters.
export function closeMatch(catalog: Exercise[], category: Category, typed: string): Exercise | undefined {
  const key = nameKey(typed);
  if (key.length < 3) return undefined;
  let best: { exercise: Exercise; distance: number } | undefined;
  for (const exercise of catalog) {
    if (exercise.category !== category) continue;
    const distance = Math.min(...exerciseNames(exercise).map((n) => { const other = nameKey(n); return other.startsWith(key) ? 0 : editDistance(key, other); }));
    if (distance <= 2 && (!best || distance < best.distance)) best = { exercise, distance };
  }
  return best?.exercise;
}
