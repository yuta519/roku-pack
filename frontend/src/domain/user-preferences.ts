import { DEFAULT_IDLE_MINUTES } from '@/domain/idle-workout';
import { KG_PER_LB, toDisplayWeight, toKg, type WeightUnit } from '@/domain/weight-unit';

export { KG_PER_LB, toDisplayWeight, toKg, type WeightUnit };

// Shared storage keys for user-level preferences (kept backward compatible with existing installs).
export const USER_PREFERENCES_KEYS = {
  weightUnit: 'roku-pack.weightUnit',
  idleMinutes: 'roku-pack.idleTimeoutMinutes',
} as const;

// User-level preferences domain. Designed so synced settings (such as notification preferences from #74)
// can plug in here cleanly as separate fields later.
export type UserPreferences = {
  weightUnit: WeightUnit;
  idleMinutes: number;
};

export const DEFAULT_WEIGHT_UNIT: WeightUnit = 'kg';

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  weightUnit: DEFAULT_WEIGHT_UNIT,
  idleMinutes: DEFAULT_IDLE_MINUTES,
};

export function parseWeightUnit(raw: string | null | undefined): WeightUnit {
  return raw === 'lb' ? 'lb' : DEFAULT_WEIGHT_UNIT;
}

export function parseIdleMinutes(raw: string | number | null | undefined): number {
  if (raw === null || raw === undefined) return DEFAULT_IDLE_MINUTES;
  if (typeof raw === 'string' && raw.trim() === '') return DEFAULT_IDLE_MINUTES;
  const parsed = typeof raw === 'number' ? raw : Number(raw);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : DEFAULT_IDLE_MINUTES;
}

export function normalizeUserPreferences(
  raw?: Partial<{ weightUnit: string | null; idleMinutes: string | number | null }>,
): UserPreferences {
  return {
    weightUnit: parseWeightUnit(raw?.weightUnit),
    idleMinutes: parseIdleMinutes(raw?.idleMinutes),
  };
}
