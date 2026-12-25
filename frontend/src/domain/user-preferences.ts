import { KG_PER_LB, toDisplayWeight, toKg, type WeightUnit } from '@/domain/weight-unit';

export { KG_PER_LB, toDisplayWeight, toKg, type WeightUnit };

// Shared storage keys for user-level preferences (kept backward compatible with existing installs).
export const USER_PREFERENCES_KEYS = {
  weightUnit: 'roku-pack.weightUnit',
} as const;

// User-level preferences domain. Designed so synced settings (such as notification preferences from #74)
// can plug in here cleanly as separate fields later.
export type UserPreferences = {
  weightUnit: WeightUnit;
};

export const DEFAULT_WEIGHT_UNIT: WeightUnit = 'kg';

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  weightUnit: DEFAULT_WEIGHT_UNIT,
};

export function parseWeightUnit(raw: string | null | undefined): WeightUnit {
  return raw === 'lb' ? 'lb' : DEFAULT_WEIGHT_UNIT;
}

export function normalizeUserPreferences(raw?: Partial<{ weightUnit: string | null }>): UserPreferences {
  return {
    weightUnit: parseWeightUnit(raw?.weightUnit),
  };
}
