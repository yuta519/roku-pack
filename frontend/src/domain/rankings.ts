import {
  type AgeBracket,
  type EditableMemberProfile,
  filterVisibleProfileFields,
  type VisibleProfileSnapshot,
} from '@/domain/editable-profile';
import { toDisplayWeight, type WeightUnit } from '@/domain/weight-unit';
import type { AuthorPet, FeedItem } from '@/domain/workout/types';

export type RankWindow = 'week' | 'month' | 'all';
export type RankMetric = 'workouts' | 'sets' | 'volume' | 'ratio';

export type RankProfileEntry = EditableMemberProfile | VisibleProfileSnapshot;

export type RankFilterOptions = {
  region?: string;
  ageBracket?: AgeBracket | '';
  profilesByMember?: Record<string, RankProfileEntry>;
};

export function resolveVisibleRankingProfile(
  raw: RankProfileEntry | undefined,
  weightUnit: WeightUnit,
): VisibleProfileSnapshot | undefined {
  if (!raw) return undefined;
  if ('visibility' in raw && raw.visibility && typeof raw.visibility === 'object') {
    return filterVisibleProfileFields(raw, 'friends', weightUnit);
  }
  return raw as VisibleProfileSnapshot;
}

export type RankEntry = {
  rank: number;
  author: string;
  isYou: boolean;
  workouts: number;
  sets: number;
  volume: number;
  value: number;
  weightUnit: WeightUnit;
  authorPet?: AuthorPet;
  region?: string;
  ageBracket?: AgeBracket;
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

function isInWindow(startedAt: string, window: RankWindow, nowMs: number): boolean {
  if (window === 'all') return true;
  const ts = Date.parse(startedAt);
  if (!Number.isFinite(ts)) return false;
  const days = window === 'week' ? 7 : 30;
  return ts >= nowMs - days * MS_PER_DAY && ts <= nowMs;
}

// Computes friends-only rankings strictly from currently loaded Activity feed items.
// Phase 2 adds strictly opt-in region, age-bracket, and bodyweight-relative ratio rankings
// using only friend-visible fields from filterVisibleProfileFields (never private data or PII).
export function computeRankings(
  items: FeedItem[],
  window: RankWindow,
  metric: RankMetric,
  weightUnit: WeightUnit = 'kg',
  now: Date = new Date(),
  filters?: RankFilterOptions,
): RankEntry[] {
  const nowMs = now.getTime();
  const regionFilter = filters?.region?.trim().toLowerCase() ?? '';
  const ageBracketFilter = filters?.ageBracket ?? '';
  const profilesByMember = filters?.profilesByMember;

  const buckets = new Map<
    string,
    {
      author: string;
      isYou: boolean;
      workouts: number;
      sets: number;
      volumeKg: number;
      authorPet?: AuthorPet;
    }
  >();

  for (const item of items) {
    if (!isInWindow(item.started_at, window, nowMs)) continue;
    const key = `${item.isYou ? '1' : '0'}:${item.author}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        author: item.author,
        isYou: item.isYou,
        workouts: 0,
        sets: 0,
        volumeKg: 0,
        authorPet: item.authorPet,
      };
      buckets.set(key, bucket);
    } else if (!bucket.authorPet && item.authorPet) {
      bucket.authorPet = item.authorPet;
    }

    bucket.workouts += 1;
    for (const set of item.sets) {
      bucket.sets += 1;
      if (Number.isFinite(set.reps) && Number.isFinite(set.weight_kg)) {
        bucket.volumeKg += set.reps * set.weight_kg;
      }
    }
  }

  const entries: RankEntry[] = [];

  for (const bucket of buckets.values()) {
    const visible = resolveVisibleRankingProfile(profilesByMember?.[bucket.author], weightUnit);

    const visibleRegion = visible?.region ? visible.region.trim() : undefined;
    const visibleBracket = visible?.ageBracket ? visible.ageBracket : undefined;
    const visibleWeightKg =
      visible?.weightKg !== undefined &&
      visible.weightKg !== null &&
      Number.isFinite(visible.weightKg) &&
      visible.weightKg > 0
        ? visible.weightKg
        : null;

    if (regionFilter && (!visibleRegion || visibleRegion.toLowerCase() !== regionFilter)) {
      continue;
    }
    if (ageBracketFilter && visibleBracket !== ageBracketFilter) {
      continue;
    }

    const volume = round1(toDisplayWeight(bucket.volumeKg, weightUnit));
    let value: number;
    if (metric === 'workouts') {
      value = bucket.workouts;
    } else if (metric === 'sets') {
      value = bucket.sets;
    } else if (metric === 'volume') {
      value = volume;
    } else {
      if (visibleWeightKg === null) continue;
      value = round2(bucket.volumeKg / visibleWeightKg);
    }

    entries.push({
      rank: 0,
      author: bucket.author,
      isYou: bucket.isYou,
      workouts: bucket.workouts,
      sets: bucket.sets,
      volume,
      value,
      weightUnit,
      authorPet: bucket.authorPet,
      ...(visibleRegion ? { region: visibleRegion } : {}),
      ...(visibleBracket ? { ageBracket: visibleBracket } : {}),
    });
  }

  entries.sort((a, b) => {
    if (b.value !== a.value) return b.value - a.value;
    if (b.workouts !== a.workouts) return b.workouts - a.workouts;
    if (b.sets !== a.sets) return b.sets - a.sets;
    if (b.volume !== a.volume) return b.volume - a.volume;
    const nameCmp = a.author.localeCompare(b.author);
    if (nameCmp !== 0) return nameCmp;
    return a.isYou === b.isYou ? 0 : a.isYou ? -1 : 1;
  });

  let prevValue: number | null = null;
  let currentRank = 0;
  return entries.map((entry, index) => {
    if (prevValue === null || entry.value !== prevValue) {
      currentRank = index + 1;
      prevValue = entry.value;
    }
    return { ...entry, rank: currentRank };
  });
}
