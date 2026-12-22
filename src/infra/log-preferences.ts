import AsyncStorage from '@react-native-async-storage/async-storage';

import { phoneSpeechLanguage, type SpeechLanguage } from '@/infra/speech';

export type LogMode = 'voice' | 'form';

const MODE_KEY = 'roku-pack.logMode';
const LANGUAGE_KEY = 'roku-pack.speechLanguage';

// The first time: Voice, in the phone's language.
export async function loadLogPreferences(): Promise<{ mode: LogMode; language: SpeechLanguage }> {
  const [mode, language] = await Promise.all([AsyncStorage.getItem(MODE_KEY), AsyncStorage.getItem(LANGUAGE_KEY)]);
  return {
    mode: mode === 'form' ? 'form' : 'voice',
    language: language === 'ja-JP' || language === 'en-US' ? language : phoneSpeechLanguage(),
  };
}

export const saveLogMode = (mode: LogMode) => AsyncStorage.setItem(MODE_KEY, mode);
export const saveSpeechLanguage = (language: SpeechLanguage) => AsyncStorage.setItem(LANGUAGE_KEY, language);
