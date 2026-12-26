import type { Category } from '@/domain/categories';
import { estimate1rmKg } from '@/domain/progress';
import { toDisplayWeight, type WeightUnit } from '@/domain/weight-unit';
import type { WorkoutCard } from '@/infra/api-client';
import type { SpeechLanguage } from '@/infra/speech';

export type FeaturedLiftSpec = {
  key: string;
  exerciseId?: string;
  name: string;
  nameJa: string;
  category: Category;
  matchNames: string[];
  bwTierThresholds?: [number, number, number, number];
};

export const DEFAULT_FEATURED_LIFTS: readonly FeaturedLiftSpec[] = [
  {
    key: 'bench',
    name: 'Bench Press',
    nameJa: 'ベンチプレス',
    category: 'chest',
    matchNames: ['bench press', 'barbell bench press'],
    bwTierThresholds: [0.75, 1.0, 1.25, 1.5],
  },
  {
    key: 'squat',
    name: 'Squat',
    nameJa: 'スクワット',
    category: 'legs',
    matchNames: ['squat', 'barbell squat', 'back squat'],
    bwTierThresholds: [1.0, 1.25, 1.75, 2.25],
  },
  {
    key: 'deadlift',
    name: 'Deadlift',
    nameJa: 'デッドリフト',
    category: 'back',
    matchNames: ['deadlift', 'barbell deadlift', 'conventional deadlift'],
    bwTierThresholds: [1.25, 1.5, 2.0, 2.5],
  },
];

export type StrengthTier = 'beginner' | 'novice' | 'intermediate' | 'advanced' | 'elite';

export type FeaturedLiftMetric = {
  spec: FeaturedLiftSpec;
  exerciseId: string | null;
  matchedName: string;
  matchedNameJa?: string;
  maxWeightKg: number;
  bestEst1rmKg: number;
  sessionCount: number;
  bwRatio: number | null;
  tier: StrengthTier | null;
};

export type StrengthGrowthPoint = {
  date: string;
  totalMaxWeightKg: number;
  totalEst1rmKg: number;
};

export type CategoryVolumeBreakdown = {
  category: Category;
  sets: number;
  volumeKg: number;
  share: number;
};

export type TrainingOverview = {
  workoutCount: number;
  totalSets: number;
  totalVolumeKg: number;
  activeWeeks: number;
  categories: CategoryVolumeBreakdown[];
};

export type StrengthDashboardSummary = {
  lifts: FeaturedLiftMetric[];
  totalMaxWeightKg: number;
  totalEst1rmKg: number;
  dotsScore: number | null;
  overallTier: StrengthTier | null;
  totalBwRatio: number | null;
  growth: StrengthGrowthPoint[];
};

const VALID_CATEGORIES = new Set<Category>(['chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'cardio', 'other']);
const DEFAULT_BW_THRESHOLDS: [number, number, number, number] = [0.5, 0.85, 1.2, 1.5];

const normalizeName = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();
const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;
const startedMs = (card: WorkoutCard) => Date.parse(card.started_at) || Date.parse(card.date) || 0;

/** Standard DOTS score for a total (kg) at bodyWeightKg (clamped to [40, 210]). */
export function computeDotsScore(totalKg: number, bodyWeightKg: number | null | undefined): number | null {
  if (!Number.isFinite(totalKg) || totalKg <= 0 || !bodyWeightKg || !Number.isFinite(bodyWeightKg) || bodyWeightKg <= 0) {
    return null;
  }
  const bw = Math.min(210, Math.max(40, bodyWeightKg));
  const denom =
    -0.000001093 * bw ** 4 +
    0.0007391293 * bw ** 3 -
    0.1918759221 * bw ** 2 +
    24.0900756 * bw -
    307.75076;
  if (denom <= 0) return null;
  const coeff = 500 / denom;
  return round1(totalKg * coeff);
}

export function classifyDotsTier(dots: number | null): StrengthTier | null {
  if (dots === null || !Number.isFinite(dots) || dots <= 0) return null;
  if (dots < 200) return 'beginner';
  if (dots < 275) return 'novice';
  if (dots < 350) return 'intermediate';
  if (dots < 425) return 'advanced';
  return 'elite';
}

export function classifyLiftBwRatio(
  ratio: number | null,
  thresholds: [number, number, number, number] = DEFAULT_BW_THRESHOLDS,
): StrengthTier | null {
  if (ratio === null || !Number.isFinite(ratio) || ratio <= 0) return null;
  if (ratio < thresholds[0]) return 'beginner';
  if (ratio < thresholds[1]) return 'novice';
  if (ratio < thresholds[2]) return 'intermediate';
  if (ratio < thresholds[3]) return 'advanced';
  return 'elite';
}

export function computeStrengthDashboard(
  cards: WorkoutCard[],
  opts: {
    aliases?: Record<string, string>;
    bodyWeightKg?: number | null;
    featuredLifts?: readonly FeaturedLiftSpec[];
  } = {},
): StrengthDashboardSummary {
  const aliases = opts.aliases ?? {};
  const bodyWeightKg = opts.bodyWeightKg ?? null;
  const featuredLifts = opts.featuredLifts ?? DEFAULT_FEATURED_LIFTS;

  const matchers = featuredLifts.map((spec) => ({
    canonicalExerciseId: spec.exerciseId ? (aliases[spec.exerciseId] ?? spec.exerciseId) : null,
    names: new Set(spec.matchNames.map(normalizeName)),
  }));
  const acc = featuredLifts.map((spec) => ({
    spec,
    exerciseId: (spec.exerciseId ? (aliases[spec.exerciseId] ?? spec.exerciseId) : null) as string | null,
    matchedName: spec.name,
    matchedNameJa: spec.nameJa as string | undefined,
    maxWeightKg: 0,
    bestEst1rmKg: 0,
    sessionCount: 0,
  }));

  const chronological = [...cards].sort((a, b) => startedMs(a) - startedMs(b));
  const growthByDate = new Map<string, StrengthGrowthPoint>();

  for (const card of chronological) {
    const matchedThisWorkout = new Set<number>();

    for (const set of card.sets) {
      const setCanonicalId = aliases[set.exercise_id] ?? set.exercise_id;
      const normalized = normalizeName(set.exercise);
      const liftIdx = matchers.findIndex((m) =>
        m.canonicalExerciseId !== null ? setCanonicalId === m.canonicalExerciseId : m.names.has(normalized),
      );
      if (liftIdx === -1) continue;

      matchedThisWorkout.add(liftIdx);
      const entry = acc[liftIdx];
      entry.exerciseId = setCanonicalId;
      entry.matchedName = set.exercise;
      if (set.exercise_ja) entry.matchedNameJa = set.exercise_ja;

      const weight = Number.isFinite(set.weight_kg) ? Math.max(0, set.weight_kg) : 0;
      const est1rm = estimate1rmKg(weight, set.reps);
      if (weight > entry.maxWeightKg) entry.maxWeightKg = weight;
      if (est1rm > entry.bestEst1rmKg) entry.bestEst1rmKg = est1rm;
    }

    if (matchedThisWorkout.size > 0) {
      for (const idx of matchedThisWorkout) {
        acc[idx].sessionCount += 1;
      }
      const totalMaxWeightKg = round1(acc.reduce((sum, l) => sum + l.maxWeightKg, 0));
      const totalEst1rmKg = round1(acc.reduce((sum, l) => sum + l.bestEst1rmKg, 0));
      growthByDate.set(card.date, { date: card.date, totalMaxWeightKg, totalEst1rmKg });
    }
  }

  const validBw = bodyWeightKg && Number.isFinite(bodyWeightKg) && bodyWeightKg > 0 ? bodyWeightKg : null;

  const lifts: FeaturedLiftMetric[] = acc.map((entry) => {
    const bwRatio = validBw && entry.bestEst1rmKg > 0 ? round2(entry.bestEst1rmKg / validBw) : null;
    const tier = classifyLiftBwRatio(bwRatio, entry.spec.bwTierThresholds);
    return {
      spec: entry.spec,
      exerciseId: entry.exerciseId,
      matchedName: entry.matchedName,
      matchedNameJa: entry.matchedNameJa,
      maxWeightKg: round1(entry.maxWeightKg),
      bestEst1rmKg: round1(entry.bestEst1rmKg),
      sessionCount: entry.sessionCount,
      bwRatio,
      tier,
    };
  });

  const totalMaxWeightKg = round1(lifts.reduce((sum, l) => sum + l.maxWeightKg, 0));
  const totalEst1rmKg = round1(lifts.reduce((sum, l) => sum + l.bestEst1rmKg, 0));
  const dotsScore = computeDotsScore(totalEst1rmKg, validBw);
  const overallTier = classifyDotsTier(dotsScore);
  const totalBwRatio = validBw && totalEst1rmKg > 0 ? round2(totalEst1rmKg / validBw) : null;
  const growth = [...growthByDate.values()].slice(-12);

  return {
    lifts,
    totalMaxWeightKg,
    totalEst1rmKg,
    dotsScore,
    overallTier,
    totalBwRatio,
    growth,
  };
}

function isoWeekKey(card: WorkoutCard): string {
  const ms = startedMs(card);
  const d = new Date(ms || Date.now());
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function computeTrainingOverview(
  cards: WorkoutCard[],
  opts: { range: '30d' | 'all'; nowMs?: number } = { range: '30d' },
): TrainingOverview {
  const nowMs = opts.nowMs ?? Date.now();
  const cutoffMs = nowMs - 30 * 86_400_000;
  const filtered = opts.range === '30d' ? cards.filter((c) => startedMs(c) >= cutoffMs) : cards;

  let totalSets = 0;
  let totalVolumeKg = 0;
  const weeks = new Set<string>();
  const byCategory = new Map<Category, { sets: number; volumeKg: number }>();

  for (const card of filtered) {
    weeks.add(isoWeekKey(card));
    for (const s of card.sets) {
      totalSets += 1;
      const weight = Number.isFinite(s.weight_kg) ? Math.max(0, s.weight_kg) : 0;
      const reps = Number.isFinite(s.reps) ? Math.max(0, s.reps) : 0;
      const vol = weight * reps;
      totalVolumeKg += vol;

      const cat: Category = VALID_CATEGORIES.has(s.category as Category) ? (s.category as Category) : 'other';
      const prev = byCategory.get(cat) ?? { sets: 0, volumeKg: 0 };
      prev.sets += 1;
      prev.volumeKg += vol;
      byCategory.set(cat, prev);
    }
  }

  const categories: CategoryVolumeBreakdown[] = [...byCategory.entries()]
    .filter(([, data]) => data.sets > 0)
    .map(([category, data]) => ({
      category,
      sets: data.sets,
      volumeKg: round1(data.volumeKg),
      share: totalSets > 0 ? data.sets / totalSets : 0,
    }))
    .sort((a, b) => b.sets - a.sets || b.volumeKg - a.volumeKg);

  return {
    workoutCount: filtered.length,
    totalSets,
    totalVolumeKg: round1(totalVolumeKg),
    activeWeeks: weeks.size,
    categories,
  };
}

export function formatStrengthShareSummary(
  summary: StrengthDashboardSummary,
  opts: { unit: WeightUnit; language: SpeechLanguage; mode: 'max' | 'est1rm'; cardTitle?: string; includeDots?: boolean },
): string {
  const { unit, language, mode, cardTitle = 'BIG3', includeDots = true } = opts;
  const isJa = language === 'ja-JP';
  const totalKg = mode === 'est1rm' ? summary.totalEst1rmKg : summary.totalMaxWeightKg;
  const totalDisplay = toDisplayWeight(totalKg, unit).toLocaleString('en-US', { maximumFractionDigits: 1 });

  const header = isJa
    ? `${cardTitle}合計 (${mode === 'est1rm' ? '推定1RM' : '最大重量'}): ${totalDisplay} ${unit}`
    : `${cardTitle} Total (${mode === 'est1rm' ? 'Est. 1RM' : 'Max Weight'}): ${totalDisplay} ${unit}`;

  const liftLines = summary.lifts.map((l) => {
    const label = isJa ? l.matchedNameJa || l.spec.nameJa : l.matchedName;
    const valKg = mode === 'est1rm' ? l.bestEst1rmKg : l.maxWeightKg;
    const valStr = valKg > 0 ? `${toDisplayWeight(valKg, unit)} ${unit}` : '—';
    return `${label}: ${valStr}`;
  });

  const scoreLine =
    includeDots && summary.dotsScore !== null
      ? isJa
        ? `DOTSスコア: ${summary.dotsScore}${summary.overallTier ? ` (${summary.overallTier})` : ''}`
        : `DOTS Score: ${summary.dotsScore}${summary.overallTier ? ` (${summary.overallTier})` : ''}`
      : null;

  return [header, ...liftLines, ...(scoreLine ? [scoreLine] : [])].join('\n');
}
