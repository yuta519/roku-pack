import type { Kudos, ReactionEmoji } from '@/domain/workout/types';

export const DEFAULT_REACTION: ReactionEmoji = '🔥';
export const REACTION_EMOJIS: readonly ReactionEmoji[] = ['🔥', '💪', '👏', '🎉'] as const;

export function isReactionEmoji(value: unknown): value is ReactionEmoji {
  return typeof value === 'string' && (REACTION_EMOJIS as readonly string[]).includes(value);
}

/** Friends-only reactions: members cannot react to their own workouts. */
export function canReactToWorkout(isYou: boolean): boolean {
  return !isYou;
}

export type KudosSummaryEntry = {
  emoji: ReactionEmoji;
  count: number;
  isMine: boolean;
};

export type KudosSummary = {
  total: number;
  counts: Partial<Record<ReactionEmoji, number>>;
  myReaction: ReactionEmoji | null;
  entries: KudosSummaryEntry[];
};

/** Summarize kudos into counts, the current user's active reaction, and ordered display entries. */
export function summarizeKudos(kudos: readonly Kudos[] = []): KudosSummary {
  const counts: Partial<Record<ReactionEmoji, number>> = {};
  let myReaction: ReactionEmoji | null = null;
  let total = 0;

  for (const item of kudos) {
    if (!isReactionEmoji(item.emoji)) continue;
    counts[item.emoji] = (counts[item.emoji] ?? 0) + 1;
    total += 1;
    if (item.isYou) {
      myReaction = item.emoji;
    }
  }

  const entries: KudosSummaryEntry[] = [];
  for (const emoji of REACTION_EMOJIS) {
    const count = counts[emoji] ?? 0;
    if (count > 0) {
      entries.push({ emoji, count, isMine: myReaction === emoji });
    }
  }

  return { total, counts, myReaction, entries };
}

/**
 * Optimistically toggle or switch the current user's reaction on a workout.
 * At most one active reaction per member: tapping the same emoji removes it;
 * tapping a different emoji replaces it.
 */
export function applyReactionToggle(
  kudos: readonly Kudos[] = [],
  params: { emoji: ReactionEmoji; author: string; created_at: string },
): Kudos[] {
  const existingMine = kudos.find((k) => k.isYou);
  const others = kudos.filter((k) => !k.isYou);
  if (existingMine && existingMine.emoji === params.emoji) {
    return others;
  }
  return [
    ...others,
    {
      emoji: params.emoji,
      author: params.author,
      isYou: true,
      created_at: params.created_at,
    },
  ];
}
