import AsyncStorage from '@react-native-async-storage/async-storage';

import { DEFAULT_IDLE_MINUTES } from '@/domain/idle-workout';
import {
  USER_PREFERENCES_KEYS,
  normalizeUserPreferences,
  parseWeightUnit,
  type UserPreferences,
  type WeightUnit,
} from '@/domain/user-preferences';
import { phoneSpeechLanguage, type SpeechLanguage } from '@/infra/speech';

export type LogMode = 'voice' | 'form';

const MODE_KEY = 'roku-pack.logMode';
const LANGUAGE_KEY = 'roku-pack.speechLanguage';
const IDLE_MINUTES_KEY = 'roku-pack.idleTimeoutMinutes';

// The first time: Voice, in the phone's language.
export async function loadLogPreferences(): Promise<{ mode: LogMode; language: SpeechLanguage; idleMinutes: number; weightUnit: WeightUnit }> {
  const [mode, language, idleRaw, weightUnit] = await Promise.all([
    AsyncStorage.getItem(MODE_KEY),
    AsyncStorage.getItem(LANGUAGE_KEY),
    AsyncStorage.getItem(IDLE_MINUTES_KEY),
    AsyncStorage.getItem(USER_PREFERENCES_KEYS.weightUnit),
  ]);
  const parsedIdle = idleRaw !== null ? Number(idleRaw) : NaN;
  const idleMinutes = Number.isInteger(parsedIdle) && parsedIdle >= 0 ? parsedIdle : DEFAULT_IDLE_MINUTES;
  return {
    mode: mode === 'form' ? 'form' : 'voice',
    language: language === 'ja-JP' || language === 'en-US' ? language : phoneSpeechLanguage(),
    idleMinutes,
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

export const saveLogMode = (mode: LogMode) => AsyncStorage.setItem(MODE_KEY, mode);
export const saveSpeechLanguage = (language: SpeechLanguage) => AsyncStorage.setItem(LANGUAGE_KEY, language);
export const saveIdleMinutes = (minutes: number) => AsyncStorage.setItem(IDLE_MINUTES_KEY, String(minutes));
export async function saveWeightUnit(unit: WeightUnit): Promise<void> {
  await AsyncStorage.setItem(USER_PREFERENCES_KEYS.weightUnit, unit);
  notifyWeightUnit(unit);
}

export async function loadUserPreferences(): Promise<UserPreferences> {
  const weightUnit = await AsyncStorage.getItem(USER_PREFERENCES_KEYS.weightUnit);
  return normalizeUserPreferences({ weightUnit });
}

export async function saveUserPreferences(prefs: Partial<UserPreferences>): Promise<void> {
  if (prefs.weightUnit !== undefined) {
    await saveWeightUnit(prefs.weightUnit);
  }
}
