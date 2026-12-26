import type { Category } from '@/domain/categories';
import { DEFAULT_FEATURED_LIFTS, type FeaturedLiftSpec } from '@/domain/strength-analytics';
import type { Exercise, WorkoutCard } from '@/infra/api-client';

export type AnalyticsCardConfig = {
  id: string;
  title: string;
  isBig3?: boolean;
  exerciseIds: string[];
};

export const DEFAULT_BIG3_CARD: AnalyticsCardConfig = {
  id: 'big3',
  title: 'BIG3',
  isBig3: true,
  exerciseIds: [],
};

export const MAX_CUSTOM_ANALYTICS_CARDS = 12;
export const MAX_CARD_EXERCISES = 6;
export const MAX_CARD_TITLE_CHARS = 32;

const VALID_CATEGORIES = new Set<Category>(['chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'cardio', 'other']);
const toCategory = (value: string | undefined): Category =>
  value && VALID_CATEGORIES.has(value as Category) ? (value as Category) : 'other';

export function sanitizeCustomAnalyticsCards(raw: unknown): AnalyticsCardConfig[] {
  if (!Array.isArray(raw)) return [];
  const result: AnalyticsCardConfig[] = [];
  const seenCardIds = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id.trim() : '';
    const title = typeof rec.title === 'string' ? rec.title.trim().slice(0, MAX_CARD_TITLE_CHARS) : '';
    if (!id || !title || seenCardIds.has(id)) continue;
    if (!Array.isArray(rec.exerciseIds)) continue;

    const exerciseIds: string[] = [];
    const seenEx = new Set<string>();
    for (const exId of rec.exerciseIds) {
      if (typeof exId !== 'string') continue;
      const trimmed = exId.trim();
      if (!trimmed || seenEx.has(trimmed)) continue;
      seenEx.add(trimmed);
      exerciseIds.push(trimmed);
      if (exerciseIds.length >= MAX_CARD_EXERCISES) break;
    }

    if (exerciseIds.length === 0) continue;

    seenCardIds.add(id);
    result.push({ id, title, exerciseIds });
    if (result.length >= MAX_CUSTOM_ANALYTICS_CARDS) break;
  }

  return result;
}

export function resolveCardFeaturedLifts(
  card: AnalyticsCardConfig,
  catalog: Exercise[],
  historyCards: WorkoutCard[],
  aliases: Record<string, string> = {},
): FeaturedLiftSpec[] {
  if (card.isBig3) {
    return [...DEFAULT_FEATURED_LIFTS];
  }

  const catalogById = new Map<string, Exercise>();
  for (const ex of catalog) {
    const canonical = aliases[ex.id] ?? ex.id;
    if (!catalogById.has(canonical)) catalogById.set(canonical, ex);
    if (!catalogById.has(ex.id)) catalogById.set(ex.id, ex);
  }

  const historyById = new Map<string, { name: string; nameJa?: string; category: Category }>();
  for (const wc of historyCards) {
    for (const s of wc.sets) {
      const canonical = aliases[s.exercise_id] ?? s.exercise_id;
      if (!historyById.has(canonical)) {
        historyById.set(canonical, {
          name: s.exercise,
          nameJa: s.exercise_ja,
          category: toCategory(s.category),
        });
      }
    }
  }

  const specs: FeaturedLiftSpec[] = [];
  const seen = new Set<string>();

  for (const rawId of card.exerciseIds) {
    const canonicalId = aliases[rawId] ?? rawId;
    if (!canonicalId || seen.has(canonicalId)) continue;
    seen.add(canonicalId);

    const catMatch = catalogById.get(canonicalId) ?? catalogById.get(rawId);
    if (catMatch) {
      specs.push({
        key: canonicalId,
        exerciseId: canonicalId,
        name: catMatch.name,
        nameJa: catMatch.name_ja || catMatch.name,
        category: catMatch.category,
        matchNames: [catMatch.name.toLowerCase()],
      });
      continue;
    }

    const histMatch = historyById.get(canonicalId);
    if (histMatch) {
      specs.push({
        key: canonicalId,
        exerciseId: canonicalId,
        name: histMatch.name,
        nameJa: histMatch.nameJa || histMatch.name,
        category: histMatch.category,
        matchNames: [histMatch.name.toLowerCase()],
      });
      continue;
    }

    specs.push({
      key: canonicalId,
      exerciseId: canonicalId,
      name: canonicalId,
      nameJa: canonicalId,
      category: 'other',
      matchNames: [canonicalId.toLowerCase()],
    });
  }

  return specs;
}
