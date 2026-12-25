import { CATEGORIES } from '@/domain/categories';
import { categoryLabel, EN, JA, localeFromLanguage, t, type I18nKey } from '@/ui/i18n';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

describe('ui/i18n', () => {
  test('every EN key has a non-empty JA translation', () => {
    const keys = Object.keys(EN) as I18nKey[];
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      expect(typeof JA[key]).toBe('string');
      expect(JA[key].trim().length).toBeGreaterThan(0);
    }
  });

  test('localeFromLanguage maps ja-JP to ja and en-US to en', () => {
    expect(localeFromLanguage('ja-JP')).toBe('ja');
    expect(localeFromLanguage('en-US')).toBe('en');
  });

  test('placeholder interpolation works in both locales', () => {
    expect(t('en', 'workoutInProgress', { duration: '15 min' })).toBe('Workout in progress · 15 min');
    expect(t('ja', 'workoutInProgress', { duration: '15 min' })).toBe('ワークアウト中 · 15 min');

    expect(t('en', 'petStreakXp', { streak: 3, xp: 40, xpToNext: 150 })).toBe('🔥 3w streak · 40/150 XP');
    expect(t('ja', 'petStreakXp', { streak: 3, xp: 40, xpToNext: 150 })).toBe('🔥 3週連続 · 40/150 XP');
  });

  test('categoryLabel covers all 8 categories in EN and JA', () => {
    expect(CATEGORIES).toHaveLength(8);
    for (const cat of CATEGORIES) {
      expect(categoryLabel(cat.id, 'en')).toBe(cat.name);
      const ja = categoryLabel(cat.id, 'ja');
      expect(ja.trim().length).toBeGreaterThan(0);
      expect(ja).not.toBe(cat.name);
    }
    expect(categoryLabel('unknown', 'ja')).toBe('その他');
  });
});
