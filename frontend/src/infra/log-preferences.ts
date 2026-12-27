import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  normalizeUserPreferences,
  parseIdleMinutes,
  parseThemePreference,
  parseWeightUnit,
  type ThemePreference,
  USER_PREFERENCES_KEYS,
  type UserPreferences,
  type WeightUnit,
} from '@/domain/user-preferences';
import { phoneSpeechLanguage, type SpeechLanguage } from '@/infra/speech';

export type LogMode = 'voice' | 'form';

const MODE_KEY = 'roku-pack.logMode';
const LANGUAGE_KEY = 'roku-pack.speechLanguage';

// The first time: Voice, in the phone's language.
export async function loadLogPreferences(): Promise<{
  mode: LogMode;
  language: SpeechLanguage;
  idleMinutes: number;
  weightUnit: WeightUnit;
}> {
  const [mode, language, idleRaw, weightUnit] = await Promise.all([
    AsyncStorage.getItem(MODE_KEY),
    AsyncStorage.getItem(LANGUAGE_KEY),
    AsyncStorage.getItem(USER_PREFERENCES_KEYS.idleMinutes),
    AsyncStorage.getItem(USER_PREFERENCES_KEYS.weightUnit),
  ]);
  return {
    mode: mode === 'form' ? 'form' : 'voice',
    language: language === 'ja-JP' || language === 'en-US' ? language : phoneSpeechLanguage(),
    idleMinutes: parseIdleMinutes(idleRaw),
    weightUnit: parseWeightUnit(weightUnit),
  };
}

type WeightUnitListener = (unit: WeightUnit) => void;
const weightUnitListeners = new Set<WeightUnitListener>();

export function subscribeWeightUnit(listener: WeightUnitListener): () => void {
  weightUnitListeners.add(listener);
  return () => {
    weightUnitListeners.delete(listener);
  };
}

function notifyWeightUnit(unit: WeightUnit) {
  for (const listener of weightUnitListeners) {
    listener(unit);
  }
}

type IdleMinutesListener = (minutes: number) => void;
const idleMinutesListeners = new Set<IdleMinutesListener>();

export function subscribeIdleMinutes(listener: IdleMinutesListener): () => void {
  idleMinutesListeners.add(listener);
  return () => {
    idleMinutesListeners.delete(listener);
  };
}

function notifyIdleMinutes(minutes: number) {
  for (const listener of idleMinutesListeners) {
    listener(minutes);
  }
}

type LanguageListener = (language: SpeechLanguage) => void;
const languageListeners = new Set<LanguageListener>();

export function subscribeLanguage(listener: LanguageListener): () => void {
  languageListeners.add(listener);
  return () => {
    languageListeners.delete(listener);
  };
}

function notifyLanguage(language: SpeechLanguage) {
  for (const listener of languageListeners) {
    listener(language);
  }
}

type ThemePreferenceListener = (theme: ThemePreference) => void;
const themePreferenceListeners = new Set<ThemePreferenceListener>();

export function subscribeThemePreference(listener: ThemePreferenceListener): () => void {
  themePreferenceListeners.add(listener);
  return () => {
    themePreferenceListeners.delete(listener);
  };
}

function notifyThemePreference(theme: ThemePreference) {
  for (const listener of themePreferenceListeners) {
    listener(theme);
  }
}

export const saveLogMode = (mode: LogMode) => AsyncStorage.setItem(MODE_KEY, mode);
export async function saveSpeechLanguage(language: SpeechLanguage): Promise<void> {
  await AsyncStorage.setItem(LANGUAGE_KEY, language);
  notifyLanguage(language);
}

export async function saveIdleMinutes(minutes: number): Promise<void> {
  const normalized = parseIdleMinutes(minutes);
  await AsyncStorage.setItem(USER_PREFERENCES_KEYS.idleMinutes, String(normalized));
  notifyIdleMinutes(normalized);
}

export async function saveWeightUnit(unit: WeightUnit): Promise<void> {
  await AsyncStorage.setItem(USER_PREFERENCES_KEYS.weightUnit, unit);
  notifyWeightUnit(unit);
}

export async function saveThemePreference(theme: ThemePreference): Promise<void> {
  const normalized = parseThemePreference(theme);
  await AsyncStorage.setItem(USER_PREFERENCES_KEYS.theme, normalized);
  notifyThemePreference(normalized);
}

export async function loadUserPreferences(): Promise<UserPreferences> {
  const [weightUnit, idleMinutes, theme] = await Promise.all([
    AsyncStorage.getItem(USER_PREFERENCES_KEYS.weightUnit),
    AsyncStorage.getItem(USER_PREFERENCES_KEYS.idleMinutes),
    AsyncStorage.getItem(USER_PREFERENCES_KEYS.theme),
  ]);
  return normalizeUserPreferences({ weightUnit, idleMinutes, theme });
}

export async function saveUserPreferences(prefs: Partial<UserPreferences>): Promise<void> {
  if (prefs.weightUnit !== undefined) {
    await saveWeightUnit(prefs.weightUnit);
  }
  if (prefs.idleMinutes !== undefined) {
    await saveIdleMinutes(prefs.idleMinutes);
  }
  if (prefs.theme !== undefined) {
    await saveThemePreference(prefs.theme);
  }
}
