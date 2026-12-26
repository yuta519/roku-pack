import { toDisplayWeight, type WeightUnit } from '@/domain/weight-unit';
import type { AuthorPet, FeedItem } from '@/domain/workout/types';

export type RankWindow = 'week' | 'month' | 'all';
export type RankMetric = 'workouts' | 'sets' | 'volume';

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
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const round1 = (n: number) => Math.round(n * 10) / 10;

function isInWindow(startedAt: string, window: RankWindow, nowMs: number): boolean {
  if (window === 'all') return true;
  const ts = Date.parse(startedAt);
  if (!Number.isFinite(ts)) return false;
  const days = window === 'week' ? 7 : 30;
  return ts >= nowMs - days * MS_PER_DAY && ts <= nowMs;
}

// Computes friends-only rankings strictly from currently loaded Activity feed items.
// Uses standard competition ranking (1, 1, 3) for ties and never exposes email or auth metadata.
export function computeRankings(
  items: FeedItem[],
  window: RankWindow,
  metric: RankMetric,
  weightUnit: WeightUnit = 'kg',
  now: Date = new Date(),
): RankEntry[] {
  const nowMs = now.getTime();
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

  const entries = Array.from(buckets.values()).map((bucket) => {
    const volume = round1(toDisplayWeight(bucket.volumeKg, weightUnit));
    const value = metric === 'workouts' ? bucket.workouts : metric === 'sets' ? bucket.sets : volume;
    return {
      rank: 0,
      author: bucket.author,
      isYou: bucket.isYou,
      workouts: bucket.workouts,
      sets: bucket.sets,
      volume,
      value,
      weightUnit,
      authorPet: bucket.authorPet,
    };
  });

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
