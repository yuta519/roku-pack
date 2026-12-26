import { DEFAULT_IDLE_MINUTES } from '@/domain/idle-workout';
import {
  DEFAULT_USER_PREFERENCES,
  DEFAULT_WEIGHT_UNIT,
  USER_PREFERENCES_KEYS,
  normalizeUserPreferences,
  parseIdleMinutes,
  parseWeightUnit,
  toDisplayWeight,
  toKg,
} from '@/domain/user-preferences';

describe('user-preferences domain', () => {
  test('uses backward-compatible storage keys and defaults', () => {
    expect(USER_PREFERENCES_KEYS.weightUnit).toBe('roku-pack.weightUnit');
    expect(USER_PREFERENCES_KEYS.idleMinutes).toBe('roku-pack.idleTimeoutMinutes');
    expect(DEFAULT_WEIGHT_UNIT).toBe('kg');
    expect(DEFAULT_USER_PREFERENCES).toEqual({ weightUnit: 'kg', idleMinutes: DEFAULT_IDLE_MINUTES });
  });

  test('parseWeightUnit accepts lb and defaults anything else to kg', () => {
    expect(parseWeightUnit('lb')).toBe('lb');
    expect(parseWeightUnit('kg')).toBe('kg');
    expect(parseWeightUnit(null)).toBe('kg');
    expect(parseWeightUnit(undefined)).toBe('kg');
    expect(parseWeightUnit('stones')).toBe('kg');
  });

  test('parseIdleMinutes accepts non-negative integers and defaults anything else', () => {
    expect(parseIdleMinutes('0')).toBe(0);
    expect(parseIdleMinutes('15')).toBe(15);
    expect(parseIdleMinutes(60)).toBe(60);
    expect(parseIdleMinutes('-5')).toBe(DEFAULT_IDLE_MINUTES);
    expect(parseIdleMinutes('12.5')).toBe(DEFAULT_IDLE_MINUTES);
    expect(parseIdleMinutes('abc')).toBe(DEFAULT_IDLE_MINUTES);
    expect(parseIdleMinutes('')).toBe(DEFAULT_IDLE_MINUTES);
    expect(parseIdleMinutes('   ')).toBe(DEFAULT_IDLE_MINUTES);
    expect(parseIdleMinutes(null)).toBe(DEFAULT_IDLE_MINUTES);
    expect(parseIdleMinutes(undefined)).toBe(DEFAULT_IDLE_MINUTES);
  });

  test('normalizeUserPreferences fills defaults cleanly', () => {
    expect(normalizeUserPreferences()).toEqual({ weightUnit: 'kg', idleMinutes: DEFAULT_IDLE_MINUTES });
    expect(normalizeUserPreferences({ weightUnit: 'lb', idleMinutes: '60' })).toEqual({ weightUnit: 'lb', idleMinutes: 60 });
    expect(normalizeUserPreferences({ weightUnit: 'lb', idleMinutes: 0 })).toEqual({ weightUnit: 'lb', idleMinutes: 0 });
    expect(normalizeUserPreferences({ weightUnit: 'invalid', idleMinutes: '-1' })).toEqual({
      weightUnit: 'kg',
      idleMinutes: DEFAULT_IDLE_MINUTES,
    });
  });

  test('re-exports weight conversion helpers', () => {
    expect(toDisplayWeight(100, 'kg')).toBe(100);
    expect(toDisplayWeight(45.359237, 'lb')).toBe(100);
    expect(toKg(100, 'lb')).toBe(45.4);
  });
});
