import {
  DEFAULT_USER_PREFERENCES,
  DEFAULT_WEIGHT_UNIT,
  USER_PREFERENCES_KEYS,
  normalizeUserPreferences,
  parseWeightUnit,
  toDisplayWeight,
  toKg,
} from '@/domain/user-preferences';

describe('user-preferences domain', () => {
  test('uses backward-compatible storage key and kg default', () => {
    expect(USER_PREFERENCES_KEYS.weightUnit).toBe('roku-pack.weightUnit');
    expect(DEFAULT_WEIGHT_UNIT).toBe('kg');
    expect(DEFAULT_USER_PREFERENCES).toEqual({ weightUnit: 'kg' });
  });

  test('parseWeightUnit accepts lb and defaults anything else to kg', () => {
    expect(parseWeightUnit('lb')).toBe('lb');
    expect(parseWeightUnit('kg')).toBe('kg');
    expect(parseWeightUnit(null)).toBe('kg');
    expect(parseWeightUnit(undefined)).toBe('kg');
    expect(parseWeightUnit('stones')).toBe('kg');
  });

  test('normalizeUserPreferences fills defaults cleanly', () => {
    expect(normalizeUserPreferences()).toEqual({ weightUnit: 'kg' });
    expect(normalizeUserPreferences({ weightUnit: 'lb' })).toEqual({ weightUnit: 'lb' });
    expect(normalizeUserPreferences({ weightUnit: 'invalid' })).toEqual({ weightUnit: 'kg' });
  });

  test('re-exports weight conversion helpers', () => {
    expect(toDisplayWeight(100, 'kg')).toBe(100);
    expect(toDisplayWeight(45.359237, 'lb')).toBe(100);
    expect(toKg(100, 'lb')).toBe(45.4);
  });
});
