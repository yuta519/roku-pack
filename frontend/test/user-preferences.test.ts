import { DEFAULT_IDLE_MINUTES } from '@/domain/idle-workout';
import {
  DEFAULT_THEME_PREFERENCE,
  DEFAULT_USER_PREFERENCES,
  DEFAULT_WEIGHT_UNIT,
  normalizeUserPreferences,
  parseIdleMinutes,
  parseThemePreference,
  parseWeightUnit,
  toDisplayWeight,
  toKg,
  USER_PREFERENCES_KEYS,
} from '@/domain/user-preferences';

describe('user-preferences domain', () => {
  test('uses backward-compatible storage keys and defaults', () => {
    expect(USER_PREFERENCES_KEYS.weightUnit).toBe('roku-pack.weightUnit');
    expect(USER_PREFERENCES_KEYS.idleMinutes).toBe('roku-pack.idleTimeoutMinutes');
    expect(USER_PREFERENCES_KEYS.theme).toBe('roku-pack.theme');
    expect(DEFAULT_WEIGHT_UNIT).toBe('kg');
    expect(DEFAULT_THEME_PREFERENCE).toBe('system');
    expect(DEFAULT_USER_PREFERENCES).toEqual({ weightUnit: 'kg', idleMinutes: DEFAULT_IDLE_MINUTES, theme: 'system' });
  });

  test('parseWeightUnit accepts lb and defaults anything else to kg', () => {
    expect(parseWeightUnit('lb')).toBe('lb');
    expect(parseWeightUnit('kg')).toBe('kg');
    expect(parseWeightUnit(null)).toBe('kg');
    expect(parseWeightUnit(undefined)).toBe('kg');
    expect(parseWeightUnit('stones')).toBe('kg');
  });

  test('parseThemePreference accepts light and dark and defaults anything else to system', () => {
    expect(parseThemePreference('light')).toBe('light');
    expect(parseThemePreference('dark')).toBe('dark');
    expect(parseThemePreference('system')).toBe('system');
    expect(parseThemePreference(null)).toBe('system');
    expect(parseThemePreference(undefined)).toBe('system');
    expect(parseThemePreference('sepia')).toBe('system');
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
    expect(normalizeUserPreferences()).toEqual({
      weightUnit: 'kg',
      idleMinutes: DEFAULT_IDLE_MINUTES,
      theme: 'system',
    });
    expect(normalizeUserPreferences({ weightUnit: 'lb', idleMinutes: '60', theme: 'dark' })).toEqual({
      weightUnit: 'lb',
      idleMinutes: 60,
      theme: 'dark',
    });
    expect(normalizeUserPreferences({ weightUnit: 'lb', idleMinutes: 0 })).toEqual({
      weightUnit: 'lb',
      idleMinutes: 0,
      theme: 'system',
    });
    expect(normalizeUserPreferences({ weightUnit: 'invalid', idleMinutes: '-1', theme: 'invalid' })).toEqual({
      weightUnit: 'kg',
      idleMinutes: DEFAULT_IDLE_MINUTES,
      theme: 'system',
    });
  });

  test('re-exports weight conversion helpers', () => {
    expect(toDisplayWeight(100, 'kg')).toBe(100);
    expect(toDisplayWeight(45.359237, 'lb')).toBe(100);
    expect(toKg(100, 'lb')).toBe(45.4);
  });
});
