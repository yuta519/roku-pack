export type WeightUnit = 'kg' | 'lb';

export const KG_PER_LB = 0.45359237;

const round1 = (n: number) => Math.round(n * 10) / 10;

// Converts stored kg to the user's display unit, rounded to 1 decimal place.
export function toDisplayWeight(weightKg: number, unit: WeightUnit): number {
  if (!Number.isFinite(weightKg)) return 0;
  return unit === 'lb' ? round1(weightKg / KG_PER_LB) : weightKg;
}

// Converts an input weight in the selected unit to kg (rounded to 1 decimal place when converting from lb).
export function toKg(weight: number, unit: WeightUnit): number {
  if (!Number.isFinite(weight)) return 0;
  return unit === 'lb' ? round1(weight * KG_PER_LB) : weight;
}
