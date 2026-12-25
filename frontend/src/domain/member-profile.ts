import { toDisplayWeight, type WeightUnit } from '@/domain/weight-unit';
import type { AuthorPet, FeedItem } from '@/domain/workout/types';

export type MemberWorkoutSummary = {
  id: string;
  started_at: string;
  finished_at: string;
  exerciseCount: number;
  setCount: number;
};

export type MemberProfileSummary = {
  author: string;
  isYou: boolean;
  workoutCount: number;
  totalSets: number;
  totalVolume: number;
  weightUnit: WeightUnit;
  lastActive: string | null;
  authorPet?: AuthorPet;
  recentWorkouts: MemberWorkoutSummary[];
};

const round1 = (n: number) => Math.round(n * 10) / 10;

// Computes a member's profile summary strictly from the currently loaded Activity feed items.
export function summarizeMemberProfile(
  items: FeedItem[],
  author: string,
  isYou: boolean,
  weightUnit: WeightUnit = 'kg',
): MemberProfileSummary {
  const matching = items
    .filter((item) => item.isYou === isYou && item.author === author)
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));

  let totalSets = 0;
  let totalVolumeKg = 0;
  let authorPet: AuthorPet | undefined;

  const recentWorkouts: MemberWorkoutSummary[] = matching.map((item) => {
    const exerciseIds = new Set<string>();
    for (const set of item.sets) {
      exerciseIds.add(set.exercise_id);
      totalSets += 1;
      totalVolumeKg += set.reps * set.weight_kg;
    }
    if (!authorPet && item.authorPet) {
      authorPet = item.authorPet;
    }
    return {
      id: item.id,
      started_at: item.started_at,
      finished_at: item.finished_at,
      exerciseCount: exerciseIds.size,
      setCount: item.sets.length,
    };
  });

  return {
    author,
    isYou,
    workoutCount: matching.length,
    totalSets,
    totalVolume: round1(toDisplayWeight(totalVolumeKg, weightUnit)),
    weightUnit,
    lastActive: matching.length > 0 ? matching[0].started_at : null,
    authorPet,
    recentWorkouts,
  };
}
