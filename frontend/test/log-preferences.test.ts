import AsyncStorage from '@react-native-async-storage/async-storage';

import { loadLogPreferences, saveLogMode, saveSpeechLanguage } from '@/infra/log-preferences';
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
  expect(await loadLogPreferences()).toEqual({ mode: 'voice', language: 'ja-JP' });
});

test('remembers the last mode and language', async () => {
  await saveLogMode('form');
  await saveSpeechLanguage('en-US');

  expect(await loadLogPreferences()).toEqual({ mode: 'form', language: 'en-US' });
});

test('ignores unknown stored values', async () => {
  await AsyncStorage.setItem('roku-pack.logMode', 'chart');
  await AsyncStorage.setItem('roku-pack.speechLanguage', 'fr-FR');

  expect(await loadLogPreferences()).toEqual({ mode: 'voice', language: 'ja-JP' });
});
