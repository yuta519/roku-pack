const mockStore = new Map<string, string>();
let mockSession: { sub: string; generation: number } | null = { sub: 'user-1', generation: 1 };

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key: string) => mockStore.get(key) ?? null),
  setItem: jest.fn(async (key: string, value: string) => {
    mockStore.set(key, value);
  }),
  removeItem: jest.fn(async (key: string) => {
    mockStore.delete(key);
  }),
}));

jest.mock('@/infra/auth', () => ({
  getSession: () => mockSession,
}));

import {
  DEFAULT_REP_RANGE,
  evaluateExerciseProgression,
  resolveRepRange,
  sanitizeRepRange,
  sanitizeRepRangeMap,
} from '@/domain/coaching';
import { coachingCueForExercise } from '@/domain/workout-suggestions';
import type { CardSet, WorkoutCard } from '@/infra/api-client';
import { loadExerciseRepRanges, saveExerciseRepRange, subscribeExerciseRepRanges } from '@/infra/rep-ranges-storage';

const DAY_MS = 24 * 60 * 60 * 1000;
const ANCHOR = Date.UTC(2026, 11, 30, 12, 0, 0);

function makeCard(id: string, daysAgo: number, sets: CardSet[]): WorkoutCard {
  const iso = new Date(ANCHOR - daysAgo * DAY_MS).toISOString();
  return { id, date: iso.slice(0, 10), started_at: iso, finished_at: iso, sets, voice_notes: [] };
}

function makeSet(exerciseId: string, weightKg: number, reps: number): CardSet {
  return {
    exercise_id: exerciseId,
    exercise: 'Bench Press',
    category: 'chest',
    position: 1,
    weight_kg: weightKg,
    reps,
  };
}

describe('per-exercise rep ranges', () => {
  beforeEach(() => {
    mockStore.clear();
    mockSession = { sub: 'user-1', generation: 1 };
  });

  test('sanitizeRepRange validates bounds and integers', () => {
    expect(sanitizeRepRange({ minReps: 6, maxReps: 10 })).toEqual({ minReps: 6, maxReps: 10 });
    expect(sanitizeRepRange({ minReps: 5.9, maxReps: 8.2 })).toEqual({ minReps: 5, maxReps: 8 });
    expect(sanitizeRepRange({ minReps: 10, maxReps: 6 })).toBeNull();
    expect(sanitizeRepRange({ minReps: 0, maxReps: 10 })).toBeNull();
    expect(sanitizeRepRange({ minReps: 8, maxReps: 60 })).toBeNull();
    expect(sanitizeRepRange(null)).toBeNull();
  });

  test('sanitizeRepRangeMap drops invalid entries', () => {
    expect(
      sanitizeRepRangeMap({
        bench: { minReps: 5, maxReps: 8 },
        bad: { minReps: 12, maxReps: 6 },
        '   ': { minReps: 6, maxReps: 10 },
      }),
    ).toEqual({ bench: { minReps: 5, maxReps: 8 } });
    expect(sanitizeRepRangeMap([])).toEqual({});
  });

  test('resolveRepRange respects aliases and falls back to default', () => {
    const overrides = { bench: { minReps: 5, maxReps: 8 } };
    expect(resolveRepRange('bb-bench', overrides, { 'bb-bench': 'bench' })).toEqual({ minReps: 5, maxReps: 8 });
    expect(resolveRepRange('squat', overrides)).toEqual(DEFAULT_REP_RANGE);
  });

  test('loads, saves, notifies subscribers, and resets per-exercise overrides in AsyncStorage', async () => {
    const updates: unknown[] = [];
    const unsub = subscribeExerciseRepRanges((m) => updates.push(m));

    expect(await loadExerciseRepRanges()).toEqual({});
    await saveExerciseRepRange('bench', { minReps: 5, maxReps: 8 });
    expect(await loadExerciseRepRanges()).toEqual({ bench: { minReps: 5, maxReps: 8 } });

    await saveExerciseRepRange('bench', null);
    expect(await loadExerciseRepRanges()).toEqual({});
    expect(updates).toHaveLength(2);
    unsub();
  });

  test('evaluateExerciseProgression and coachingCueForExercise honor custom rep ranges', () => {
    const cards = [
      makeCard('w1', 14, [makeSet('bench', 80, 7)]),
      makeCard('w2', 7, [makeSet('bench', 80, 8)]),
      makeCard('w3', 1, [makeSet('bench', 80, 8)]),
    ];

    // Default 8-12 says keep_building
    const defaultResult = evaluateExerciseProgression(cards, 'bench', { nowMs: ANCHOR });
    expect(defaultResult?.status).toBe('keep_building');

    // Custom 5-8 says ready_to_bump!
    const customCue = coachingCueForExercise({
      exerciseId: 'bench',
      history: cards,
      unit: 'kg',
      repRanges: { bench: { minReps: 5, maxReps: 8 } },
      nowMs: ANCHOR,
    });
    expect(customCue?.status).toBe('ready_to_bump');
    expect(customCue?.suggestedWeightDisplay).toBe(82.5);
    expect(customCue?.suggestedReps).toBe(5);
  });
});
