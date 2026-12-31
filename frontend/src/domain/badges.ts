import {
  computePetState,
  PET_STAGE_META,
  PET_STARTERS,
  type PetStage,
  type PetState,
  xpNeededForLevel,
} from '@/domain/pet/pet';
import type { WorkoutCard } from '@/domain/workout/types';

export type BadgeId =
  | 'first_workout'
  | 'workouts_5'
  | 'workouts_25'
  | 'sets_50'
  | 'sets_250'
  | 'streak_3w'
  | 'variety_4'
  | 'volume_5000'
  | 'level_5'
  | 'level_10'
  | 'level_15'
  | 'level_20'
  | 'level_30'
  | 'level_50'
  | 'days_10'
  | 'days_50'
  | 'days_100'
  | 'days_250'
  | 'days_500'
  | 'days_1000';

export type BadgeCategory = 'milestone' | 'streak' | 'variety' | 'volume';

export type BadgeGroupId = 'training_days' | 'levels' | 'workouts_sets' | 'strength_consistency';

export type BadgeGroup = {
  id: BadgeGroupId;
  label: string;
  labelJa: string;
  badges: BadgeStatus[];
  unlockedCount: number;
  totalCount: number;
};

export type BadgeDefinition = {
  id: BadgeId;
  title: string;
  titleJa?: string;
  emoji: string;
  description: string;
  descriptionJa?: string;
  category: BadgeCategory;
  target: number;
};

export type PersistedBadgeUnlocks = {
  badges: Record<string, string>;
  companions: Record<string, string>;
};

export type BadgeStatus = BadgeDefinition & {
  unlocked: boolean;
  progress: number;
  progressPct: number;
  unlockedAt?: string;
};

export type EvolutionStageInfo = {
  currentStage: PetStage;
  currentLabel: string;
  currentBadge: string;
  stageIndex: number;
  nextStage: PetStage | null;
  nextLabel: string | null;
  nextLevel: number | null;
  level: number;
  xp: number;
  xpInStage: number;
  xpNeededForNextStage: number;
  progressToNextStagePct: number;
};

export type CollectionEntry = {
  id: string;
  name: string;
  speciesLabel: string;
  emoji: string;
  isStarter: boolean;
  unlocked: boolean;
  unlockHint: string;
  unlockedAt?: string;
};

export type BadgesAndCollectionSummary = {
  petState: PetState;
  evolution: EvolutionStageInfo;
  badges: BadgeStatus[];
  unlockedBadgeCount: number;
  collection: CollectionEntry[];
  unlockedCompanionCount: number;
  totals: {
    workouts: number;
    sets: number;
    volumeKg: number;
    distinctCategories: number;
    weeklyStreak: number;
    trainingDays: number;
  };
};

export const BADGE_DEFINITIONS: readonly BadgeDefinition[] = [
  {
    id: 'first_workout',
    title: 'First Step',
    emoji: '👟',
    description: 'Complete your first workout',
    category: 'milestone',
    target: 1,
  },
  {
    id: 'workouts_5',
    title: 'Getting Serious',
    emoji: '📅',
    description: 'Complete 5 workouts',
    category: 'milestone',
    target: 5,
  },
  {
    id: 'workouts_25',
    title: 'Gym Regular',
    emoji: '🏟',
    description: 'Complete 25 workouts',
    category: 'milestone',
    target: 25,
  },
  {
    id: 'sets_50',
    title: 'Set Builder',
    emoji: '🧱',
    description: 'Log 50 total sets',
    category: 'milestone',
    target: 50,
  },
  {
    id: 'sets_250',
    title: 'Iron Habit',
    emoji: '⚙',
    description: 'Log 250 total sets',
    category: 'milestone',
    target: 250,
  },
  {
    id: 'streak_3w',
    title: '3-Week Streak',
    emoji: '🔥',
    description: 'Train 3 consecutive weeks',
    category: 'streak',
    target: 3,
  },
  {
    id: 'variety_4',
    title: 'All-Rounder',
    emoji: '🧭',
    description: 'Train 4 different muscle categories',
    category: 'variety',
    target: 4,
  },
  {
    id: 'volume_5000',
    title: '5 Ton Club',
    emoji: '🏋',
    description: 'Lift 5,000 kg cumulative volume',
    category: 'volume',
    target: 5000,
  },
  {
    id: 'level_5',
    title: 'Rising Lifter',
    titleJa: 'ライジングリフター',
    emoji: '⬆️',
    description: 'Reach User Level 5',
    descriptionJa: 'ユーザーレベル5に到達',
    category: 'milestone',
    target: 5,
  },
  {
    id: 'level_10',
    title: 'Dedicated Athlete',
    titleJa: 'デディケイテッドアスリート',
    emoji: '💪',
    description: 'Reach User Level 10',
    descriptionJa: 'ユーザーレベル10に到達',
    category: 'milestone',
    target: 10,
  },
  {
    id: 'level_15',
    title: 'Iron Veteran',
    titleJa: 'アイアンベテラン',
    emoji: '🛡️',
    description: 'Reach User Level 15',
    descriptionJa: 'ユーザーレベル15に到達',
    category: 'milestone',
    target: 15,
  },
  {
    id: 'level_20',
    title: 'Peak Performer',
    titleJa: 'ピークパフォーマー',
    emoji: '🏆',
    description: 'Reach User Level 20',
    descriptionJa: 'ユーザーレベル20に到達',
    category: 'milestone',
    target: 20,
  },
  {
    id: 'level_30',
    title: 'Legend in Training',
    titleJa: 'レジェンド修行中',
    emoji: '👑',
    description: 'Reach User Level 30',
    descriptionJa: 'ユーザーレベル30に到達',
    category: 'milestone',
    target: 30,
  },
  {
    id: 'level_50',
    title: 'Hall of Fame',
    titleJa: '殿堂入り',
    emoji: '🌟',
    description: 'Reach User Level 50',
    descriptionJa: 'ユーザーレベル50に到達',
    category: 'milestone',
    target: 50,
  },
  {
    id: 'days_10',
    title: '10 Training Days',
    titleJa: 'トレーニング10日',
    emoji: '🗓️',
    description: 'Train on 10 distinct days',
    descriptionJa: '10日間トレーニングを記録',
    category: 'milestone',
    target: 10,
  },
  {
    id: 'days_50',
    title: '50 Training Days',
    titleJa: 'トレーニング50日',
    emoji: '📆',
    description: 'Train on 50 distinct days',
    descriptionJa: '50日間トレーニングを記録',
    category: 'milestone',
    target: 50,
  },
  {
    id: 'days_100',
    title: '100-Day Club',
    titleJa: '100日クラブ',
    emoji: '💯',
    description: 'Train on 100 distinct days',
    descriptionJa: '100日間トレーニングを記録',
    category: 'milestone',
    target: 100,
  },
  {
    id: 'days_250',
    title: '250 Training Days',
    titleJa: 'トレーニング250日',
    emoji: '🔥',
    description: 'Train on 250 distinct days',
    descriptionJa: '250日間トレーニングを記録',
    category: 'milestone',
    target: 250,
  },
  {
    id: 'days_500',
    title: '500 Training Days',
    titleJa: 'トレーニング500日',
    emoji: '🏅',
    description: 'Train on 500 distinct days',
    descriptionJa: '500日間トレーニングを記録',
    category: 'milestone',
    target: 500,
  },
  {
    id: 'days_1000',
    title: '1,000-Day Legend',
    titleJa: '1000日レジェンド',
    emoji: '🏆',
    description: 'Train on 1,000 distinct days',
    descriptionJa: '1000日間トレーニングを記録',
    category: 'milestone',
    target: 1000,
  },
] as const;

const STAGE_TIERS: readonly { stage: PetStage; minLevel: number }[] = [
  { stage: 'baby', minLevel: 1 },
  { stage: 'rookie', minLevel: 3 },
  { stage: 'lifter', minLevel: 6 },
  { stage: 'beast', minLevel: 10 },
  { stage: 'legend', minLevel: 15 },
] as const;

function cumulativeXpToReachLevel(level: number): number {
  let total = 0;
  for (let l = 1; l < level; l += 1) {
    total += xpNeededForLevel(l);
  }
  return total;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

// Computes exact progress within the current PetStage toward the next evolution stage.
export function computeEvolutionProgress(petState: PetState): EvolutionStageInfo {
  const stageIndex = STAGE_TIERS.findIndex((t) => t.stage === petState.stage);
  const safeIndex = stageIndex >= 0 ? stageIndex : 0;
  const currentTier = STAGE_TIERS[safeIndex];
  const nextTier = safeIndex < STAGE_TIERS.length - 1 ? STAGE_TIERS[safeIndex + 1] : null;
  const currentMeta = PET_STAGE_META[currentTier.stage];

  if (!nextTier) {
    const stageFloorXp = cumulativeXpToReachLevel(currentTier.minLevel);
    return {
      currentStage: currentTier.stage,
      currentLabel: currentMeta.label,
      currentBadge: currentMeta.badge,
      stageIndex: safeIndex,
      nextStage: null,
      nextLabel: null,
      nextLevel: null,
      level: petState.level,
      xp: petState.xp,
      xpInStage: Math.max(0, petState.xp - stageFloorXp),
      xpNeededForNextStage: 0,
      progressToNextStagePct: 100,
    };
  }

  const stageFloorXp = cumulativeXpToReachLevel(currentTier.minLevel);
  const nextFloorXp = cumulativeXpToReachLevel(nextTier.minLevel);
  const span = Math.max(1, nextFloorXp - stageFloorXp);
  const xpInStage = Math.max(0, Math.min(span, petState.xp - stageFloorXp));

  return {
    currentStage: currentTier.stage,
    currentLabel: currentMeta.label,
    currentBadge: currentMeta.badge,
    stageIndex: safeIndex,
    nextStage: nextTier.stage,
    nextLabel: PET_STAGE_META[nextTier.stage].label,
    nextLevel: nextTier.minLevel,
    level: petState.level,
    xp: petState.xp,
    xpInStage,
    xpNeededForNextStage: span,
    progressToNextStagePct: clampPct((xpInStage / span) * 100),
  };
}

export function mergeBadgeUnlocks(
  summary: BadgesAndCollectionSummary,
  persisted?: PersistedBadgeUnlocks | null,
): BadgesAndCollectionSummary {
  if (!persisted) return summary;
  const badges: BadgeStatus[] = summary.badges.map((badge) => {
    const persistedAt = persisted.badges[badge.id];
    const unlocked = badge.unlocked || Boolean(persistedAt);
    return {
      ...badge,
      unlocked,
      progressPct: unlocked ? 100 : badge.progressPct,
      ...(persistedAt ? { unlockedAt: persistedAt } : {}),
    };
  });
  const collection: CollectionEntry[] = summary.collection.map((entry) => {
    const persistedAt = persisted.companions[entry.id];
    const unlocked = entry.unlocked || Boolean(persistedAt);
    return {
      ...entry,
      unlocked,
      ...(persistedAt ? { unlockedAt: persistedAt } : {}),
    };
  });
  return {
    ...summary,
    badges,
    unlockedBadgeCount: badges.filter((b) => b.unlocked).length,
    collection,
    unlockedCompanionCount: collection.filter((c) => c.unlocked).length,
  };
}

// Pure deterministic unlock engine extending the existing pets system (Phase 1, zero backend changes).
// All companions are 100% original designs with no copyrighted character names or sprites.
export function computeBadgesAndCollection(
  workouts: Pick<WorkoutCard, 'date' | 'started_at' | 'sets'>[],
  now: Date = new Date(),
  persisted?: PersistedBadgeUnlocks | null,
): BadgesAndCollectionSummary {
  const petState = computePetState(workouts, now);
  const evolution = computeEvolutionProgress(petState);

  let sets = 0;
  let volumeKg = 0;
  const categories = new Set<string>();

  for (const w of workouts) {
    for (const s of w.sets) {
      sets += 1;
      if (s.category) categories.add(s.category);
      if (Number.isFinite(s.reps) && Number.isFinite(s.weight_kg) && s.reps > 0 && s.weight_kg > 0) {
        volumeKg += s.reps * s.weight_kg;
      }
    }
  }

  volumeKg = Math.round(volumeKg * 10) / 10;
  const workoutCount = workouts.length;
  const distinctCategories = categories.size;
  const weeklyStreak = petState.weeklyStreak;
  const trainingDaysSet = new Set<string>();
  for (const w of workouts) {
    const day = (w.date || w.started_at.slice(0, 10)).trim();
    if (day) trainingDaysSet.add(day);
  }
  const trainingDays = trainingDaysSet.size;

  const progressFor = (id: BadgeId): number => {
    switch (id) {
      case 'first_workout':
      case 'workouts_5':
      case 'workouts_25':
        return workoutCount;
      case 'sets_50':
      case 'sets_250':
        return sets;
      case 'streak_3w':
        return weeklyStreak;
      case 'variety_4':
        return distinctCategories;
      case 'volume_5000':
        return volumeKg;
      case 'level_5':
      case 'level_10':
      case 'level_15':
      case 'level_20':
      case 'level_30':
      case 'level_50':
        return evolution.level;
      case 'days_10':
      case 'days_50':
      case 'days_100':
      case 'days_250':
      case 'days_500':
      case 'days_1000':
        return trainingDays;
    }
  };

  const badges: BadgeStatus[] = BADGE_DEFINITIONS.map((def) => {
    const raw = progressFor(def.id);
    const unlocked = raw >= def.target;
    return {
      ...def,
      unlocked,
      progress: Math.min(raw, def.target),
      progressPct: unlocked ? 100 : clampPct((raw / def.target) * 100),
    };
  });

  const collection: CollectionEntry[] = [
    {
      id: 'shiba',
      name: PET_STARTERS.shiba.defaultName,
      speciesLabel: PET_STARTERS.shiba.label,
      emoji: PET_STARTERS.shiba.emoji,
      isStarter: true,
      unlocked: true,
      unlockHint: 'Starter companion',
    },
    {
      id: 'bear',
      name: PET_STARTERS.bear.defaultName,
      speciesLabel: PET_STARTERS.bear.label,
      emoji: PET_STARTERS.bear.emoji,
      isStarter: true,
      unlocked: true,
      unlockHint: 'Starter companion',
    },
    {
      id: 'cat',
      name: PET_STARTERS.cat.defaultName,
      speciesLabel: PET_STARTERS.cat.label,
      emoji: PET_STARTERS.cat.emoji,
      isStarter: true,
      unlocked: true,
      unlockHint: 'Starter companion',
    },
    {
      id: 'fox',
      name: 'Ember',
      speciesLabel: 'Cloud Fox',
      emoji: '🦊',
      isStarter: false,
      unlocked: workoutCount >= 5,
      unlockHint: 'Complete 5 workouts',
    },
    {
      id: 'otter',
      name: 'Drift',
      speciesLabel: 'River Otter',
      emoji: '🦦',
      isStarter: false,
      unlocked: sets >= 100,
      unlockHint: 'Log 100 total sets',
    },
    {
      id: 'owl',
      name: 'Sage',
      speciesLabel: 'Iron Owl',
      emoji: '🦉',
      isStarter: false,
      unlocked: weeklyStreak >= 4,
      unlockHint: 'Reach a 4-week streak',
    },
  ];

  const summary: BadgesAndCollectionSummary = {
    petState,
    evolution,
    badges,
    unlockedBadgeCount: badges.filter((b) => b.unlocked).length,
    collection,
    unlockedCompanionCount: collection.filter((c) => c.unlocked).length,
    totals: {
      workouts: workoutCount,
      sets,
      volumeKg,
      distinctCategories,
      weeklyStreak,
      trainingDays,
    },
  };

  return persisted ? mergeBadgeUnlocks(summary, persisted) : summary;
}
const BADGE_GROUP_META: readonly { id: BadgeGroupId; label: string; labelJa: string }[] = [
  { id: 'training_days', label: 'Training Days', labelJa: 'トレーニング日数' },
  { id: 'levels', label: 'Levels', labelJa: 'レベル' },
  { id: 'workouts_sets', label: 'Workouts & Sets', labelJa: '回数・セット' },
  { id: 'strength_consistency', label: 'Strength & Consistency', labelJa: '継続・バランス' },
];

export function badgeGroupFor(id: BadgeId): BadgeGroupId {
  if (id.startsWith('days_')) return 'training_days';
  if (id.startsWith('level_')) return 'levels';
  if (id === 'first_workout' || id.startsWith('workouts_') || id.startsWith('sets_')) return 'workouts_sets';
  return 'strength_consistency';
}

export function groupBadges(badges: readonly BadgeStatus[]): BadgeGroup[] {
  const byGroup = new Map<BadgeGroupId, BadgeStatus[]>();
  for (const badge of badges) {
    const gid = badgeGroupFor(badge.id);
    const list = byGroup.get(gid) ?? [];
    list.push(badge);
    byGroup.set(gid, list);
  }
  return BADGE_GROUP_META.map((meta) => {
    const list = byGroup.get(meta.id) ?? [];
    return {
      ...meta,
      badges: list,
      unlockedCount: list.filter((item) => item.unlocked).length,
      totalCount: list.length,
    };
  }).filter((group) => group.totalCount > 0);
}

export function formatBadgeRemainingLabel(badge: Pick<BadgeStatus, 'progress' | 'target'>, isJa: boolean): string {
  const remaining = Math.max(0, Math.round((badge.target - badge.progress) * 10) / 10);
  return isJa
    ? `${badge.progress} / ${badge.target}・あと${remaining}`
    : `${badge.progress} / ${badge.target} · ${remaining} to go`;
}
