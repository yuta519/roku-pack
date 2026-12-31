// Deterministic double-progression coaching evaluator (no LLM math).
import type { CardSet, WorkoutCard } from './types';
import { toDisplayWeight, toKg, type WeightUnit } from './weight-unit';

export type CoachingStatus = 'ready_to_bump' | 'keep_building' | 'hold_or_ease';

export type CoachingSessionPoint = {
  workoutId: string;
  date: string;
  startedAt: string;
  workingWeightKg: number;
  /** Best reps achieved at the working weight in this session. */
  topReps: number;
  /** Average reps across working sets at the working weight (rounded to 1 decimal). */
  avgReps: number;
  /** Number of working sets counted at the working weight. */
  workingSetCount: number;
};

export type ExerciseCoachingOptions = {
  /** Display and increment unit for weight suggestions. Defaults to `'kg'`. */
  unit?: WeightUnit;
  /** Target rep range minimum for double progression. Defaults to `8`. */
  targetMinReps?: number;
  /** Target rep range maximum for double progression. Defaults to `12`. */
  targetMaxReps?: number;
  /** Lookback window in weeks. Defaults to `8`. */
  lookbackWeeks?: number;
  /** Maximum recent sessions to inspect (clamped to `[3, 6]`). Defaults to `6`. */
  maxSessions?: number;
  /** Minimum matching working-weight sessions required. Defaults to `3`. */
  minSessions?: number;
  /** Reference timestamp in ms for lookback filtering. Defaults to latest session time. */
  nowMs?: number;
  /** Canonical exercise ID aliases map (matches `progress.ts`). */
  aliases?: Record<string, string>;
  /** Custom bump increment in the active unit (default: `2.5` kg / `5` lb). */
  weightStep?: number;
};

export type ExerciseCoachingResult = {
  exerciseId: string;
  status: CoachingStatus;
  unit: WeightUnit;
  workingWeightKg: number;
  targetMinReps: number;
  targetMaxReps: number;
  /** Up to 3 most recent sessions (oldest -> newest) at the working weight. */
  recentSessions: CoachingSessionPoint[];
  /** Suggested next working weight in kg. */
  suggestedWeightKg: number;
  /** Suggested next working weight rounded for the active display unit. */
  suggestedWeightDisplay: number;
  /** Suggested next rep target at `suggestedWeightKg`. */
  suggestedReps: number;
  /** Rep delta to beat next session (`0` when ready to bump or holding). */
  repsToBeat: number;
  /** Lighter fallback weight in kg when `status === 'hold_or_ease'`. */
  easeWeightKg: number | null;
  /** Lighter fallback weight in display unit when `status === 'hold_or_ease'`. */
  easeWeightDisplay: number | null;
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const WARMUP_RATIO = 0.75;
const EASE_FACTOR = 0.9;
const MIN_WEIGHT_TOLERANCE_KG = 1.25;
const WEIGHT_TOLERANCE_RATIO = 0.025;

const canonicalId = (id: string, aliases: Record<string, string>) => aliases[id] ?? id;
const startedMs = (card: WorkoutCard) => Date.parse(card.started_at) || Date.parse(card.date) || 0;
const round1 = (n: number) => Math.round(n * 10) / 10;

function roundToStep(value: number, step: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (!Number.isFinite(step) || step <= 0) return round1(value);
  return round1(Math.round(value / step) * step);
}

function defaultStep(unit: WeightUnit): number {
  return unit === 'lb' ? 5 : 2.5;
}

function weightToleranceKg(anchorKg: number): number {
  return Math.max(MIN_WEIGHT_TOLERANCE_KG, anchorKg * WEIGHT_TOLERANCE_RATIO);
}

function isValidSet(set: CardSet): boolean {
  return (
    Number.isFinite(set.weight_kg) && Number.isFinite(set.reps) && set.weight_kg > 0 && set.reps > 0 && set.reps < 200
  );
}

function summarizeWorkingSets(card: WorkoutCard, exerciseSets: CardSet[]): CoachingSessionPoint | null {
  const valid = exerciseSets.filter(isValidSet);
  if (valid.length === 0) return null;

  const maxWeightKg = Math.max(...valid.map((s) => s.weight_kg));
  // Drop warmup sets strictly below 75% of the session's top working weight.
  const nonWarmup = valid.filter((s) => s.weight_kg >= maxWeightKg * WARMUP_RATIO);
  if (nonWarmup.length === 0) return null;

  // Group working sets near the session's top weight so back-off sets do not dilute rep math.
  const topTol = weightToleranceKg(maxWeightKg);
  const working = nonWarmup.filter((s) => Math.abs(s.weight_kg - maxWeightKg) <= topTol);
  if (working.length === 0) return null;

  const topReps = Math.max(...working.map((s) => s.reps));
  const avgReps = round1(working.reduce((sum, s) => sum + s.reps, 0) / working.length);

  return {
    workoutId: card.id,
    date: card.date,
    startedAt: card.started_at,
    workingWeightKg: round1(maxWeightKg),
    topReps,
    avgReps,
    workingSetCount: working.length,
  };
}

function matchesWorkingWeight(point: CoachingSessionPoint, anchorKg: number): boolean {
  return Math.abs(point.workingWeightKg - anchorKg) <= weightToleranceKg(anchorKg);
}

function classifyStatus(recent: CoachingSessionPoint[], targetMaxReps: number): CoachingStatus {
  const latest = recent[recent.length - 1];
  const prev = recent[recent.length - 2];
  const first = recent[0];

  // Ready to bump: cleanly hit the top of the rep range and sustained strong work across recent sets.
  if (latest.topReps >= targetMaxReps) {
    const strongAverage = latest.avgReps >= targetMaxReps - 0.5;
    const repeatedNearTop = prev !== undefined && prev.topReps >= targetMaxReps - 1;
    if (strongAverage || repeatedNearTop) {
      return 'ready_to_bump';
    }
  }

  // Hold or ease: stalled flat/declining across 3 sessions, or a sharp drop (>= 2 reps) from last session.
  const sharpDip = prev !== undefined && latest.topReps <= prev.topReps - 2 && latest.topReps < targetMaxReps;
  const stalledThree =
    recent.length >= 3 &&
    first.topReps >= prev.topReps &&
    prev.topReps >= latest.topReps &&
    latest.topReps < targetMaxReps;

  if (sharpDip || stalledThree) {
    return 'hold_or_ease';
  }

  return 'keep_building';
}

/**
 * Evaluates an exercise's recent working-weight sessions with strictly deterministic
 * double-progression rules. Returns `null` when there is insufficient history.
 */
export function evaluateExerciseProgression(
  cards: readonly WorkoutCard[],
  exerciseId: string,
  options: ExerciseCoachingOptions = {},
): ExerciseCoachingResult | null {
  const unit: WeightUnit = options.unit ?? 'kg';
  const targetMinReps = Math.max(1, Math.floor(options.targetMinReps ?? 8));
  const targetMaxReps = Math.max(targetMinReps, Math.floor(options.targetMaxReps ?? 12));
  const lookbackWeeks = Math.max(1, options.lookbackWeeks ?? 8);
  const maxSessions = Math.min(6, Math.max(3, Math.floor(options.maxSessions ?? 6)));
  const minSessions = Math.max(1, Math.floor(options.minSessions ?? 3));
  const aliases = options.aliases ?? {};
  const step = options.weightStep ?? defaultStep(unit);
  const targetId = canonicalId(exerciseId, aliases);

  const relevantCards = cards
    .map((card) => {
      const sets = card.sets.filter((s) => canonicalId(s.exercise_id, aliases) === targetId);
      return { card, sets, timeMs: startedMs(card) };
    })
    .filter((entry) => entry.sets.length > 0)
    .sort((a, b) => a.timeMs - b.timeMs || a.card.date.localeCompare(b.card.date));

  if (relevantCards.length === 0) return null;

  const anchorMs = options.nowMs ?? relevantCards[relevantCards.length - 1].timeMs;
  const cutoffMs = anchorMs - lookbackWeeks * WEEK_MS;

  const points: CoachingSessionPoint[] = [];
  for (const entry of relevantCards) {
    if (entry.timeMs > 0 && entry.timeMs < cutoffMs) continue;
    if (entry.timeMs > 0 && options.nowMs !== undefined && entry.timeMs > options.nowMs) continue;
    const summary = summarizeWorkingSets(entry.card, entry.sets);
    if (summary) points.push(summary);
  }

  if (points.length === 0) return null;

  const cappedPoints = points.slice(-maxSessions);
  const activeWeightKg = cappedPoints[cappedPoints.length - 1].workingWeightKg;
  const matched = cappedPoints.filter((p) => matchesWorkingWeight(p, activeWeightKg));

  if (matched.length < minSessions) return null;

  const recentSessions = matched.slice(-3);
  const latest = recentSessions[recentSessions.length - 1];
  const status = classifyStatus(recentSessions, targetMaxReps);
  const currentDisplay = toDisplayWeight(activeWeightKg, unit);

  if (status === 'ready_to_bump') {
    const suggestedWeightDisplay = round1(currentDisplay + step);
    const suggestedWeightKg = round1(toKg(suggestedWeightDisplay, unit));
    return {
      exerciseId: targetId,
      status,
      unit,
      workingWeightKg: activeWeightKg,
      targetMinReps,
      targetMaxReps,
      recentSessions,
      suggestedWeightKg,
      suggestedWeightDisplay,
      suggestedReps: targetMinReps,
      repsToBeat: 0,
      easeWeightKg: null,
      easeWeightDisplay: null,
    };
  }

  if (status === 'hold_or_ease') {
    const rawEaseDisplay = Math.max(step, currentDisplay * EASE_FACTOR);
    const easeWeightDisplay = roundToStep(rawEaseDisplay, step);
    const easeWeightKg = round1(toKg(easeWeightDisplay, unit));
    return {
      exerciseId: targetId,
      status,
      unit,
      workingWeightKg: activeWeightKg,
      targetMinReps,
      targetMaxReps,
      recentSessions,
      suggestedWeightKg: activeWeightKg,
      suggestedWeightDisplay: currentDisplay,
      suggestedReps: latest.topReps,
      repsToBeat: 0,
      easeWeightKg,
      easeWeightDisplay,
    };
  }

  // keep_building: target +1 rep at the same working weight (clamped to targetMaxReps).
  const suggestedReps = Math.min(targetMaxReps, latest.topReps + 1);
  return {
    exerciseId: targetId,
    status,
    unit,
    workingWeightKg: activeWeightKg,
    targetMinReps,
    targetMaxReps,
    recentSessions,
    suggestedWeightKg: activeWeightKg,
    suggestedWeightDisplay: currentDisplay,
    suggestedReps,
    repsToBeat: Math.max(0, suggestedReps - latest.topReps),
    easeWeightKg: null,
    easeWeightDisplay: null,
  };
}
export type RepRange = {
  minReps: number;
  maxReps: number;
};

export type RepRangeMap = Record<string, RepRange>;

export const DEFAULT_REP_RANGE: RepRange = { minReps: 8, maxReps: 12 };

export const REP_RANGE_PRESETS: readonly RepRange[] = [
  { minReps: 5, maxReps: 8 },
  { minReps: 6, maxReps: 10 },
  { minReps: 8, maxReps: 12 },
  { minReps: 10, maxReps: 15 },
];

export function sanitizeRepRange(raw: unknown): RepRange | null {
  if (!raw || typeof raw !== 'object') return null;
  const minRaw = (raw as { minReps?: unknown }).minReps;
  const maxRaw = (raw as { maxReps?: unknown }).maxReps;
  if (typeof minRaw !== 'number' || typeof maxRaw !== 'number') return null;
  if (!Number.isFinite(minRaw) || !Number.isFinite(maxRaw)) return null;
  const minReps = Math.floor(minRaw);
  const maxReps = Math.floor(maxRaw);
  if (minReps < 1 || maxReps > 50 || minReps > maxReps) return null;
  return { minReps, maxReps };
}

export function sanitizeRepRangeMap(raw: unknown): RepRangeMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: RepRangeMap = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = key.trim();
    if (!cleanKey) continue;
    const cleanRange = sanitizeRepRange(value);
    if (cleanRange) result[cleanKey] = cleanRange;
  }
  return result;
}

export function resolveRepRange(
  exerciseId: string,
  overrides?: RepRangeMap,
  aliases: Record<string, string> = {},
): RepRange {
  if (!overrides) return DEFAULT_REP_RANGE;
  const cid = canonicalId(exerciseId, aliases);
  return overrides[cid] ?? overrides[exerciseId] ?? DEFAULT_REP_RANGE;
}
