import AsyncStorage from '@react-native-async-storage/async-storage';

import { loadLogPreferences, saveIdleMinutes, saveLogMode, saveSpeechLanguage } from '@/infra/log-preferences';
import { phoneSpeechLanguage } from '@/infra/speech';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/infra/speech', () => ({ phoneSpeechLanguage: jest.fn() }));

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(phoneSpeechLanguage).mockReturnValue('ja-JP');
});

test('the first time: Voice, in the phone language', async () => {
  expect(await loadLogPreferences()).toEqual({ mode: 'voice', language: 'ja-JP', idleMinutes: 30 });
});

test('remembers the last mode, language, and idle timeout', async () => {
  await saveLogMode('form');
  await saveSpeechLanguage('en-US');
  await saveIdleMinutes(60);

  expect(await loadLogPreferences()).toEqual({ mode: 'form', language: 'en-US', idleMinutes: 60 });
});

test('ignores unknown stored values', async () => {
  await AsyncStorage.setItem('roku-pack.logMode', 'chart');
  await AsyncStorage.setItem('roku-pack.speechLanguage', 'fr-FR');
  await AsyncStorage.setItem('roku-pack.idleTimeoutMinutes', '-5');

  expect(await loadLogPreferences()).toEqual({ mode: 'voice', language: 'ja-JP', idleMinutes: 30 });
});
