import AsyncStorage from '@react-native-async-storage/async-storage';

import { loadLogPreferences, saveIdleMinutes, saveLogMode, saveSpeechLanguage, saveUserPreferences, saveWeightUnit, subscribeWeightUnit } from '@/infra/log-preferences';
import { phoneSpeechLanguage } from '@/infra/speech';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/infra/speech', () => ({ phoneSpeechLanguage: jest.fn() }));

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(phoneSpeechLanguage).mockReturnValue('ja-JP');
});

test('the first time: Voice, in the phone language, kg unit', async () => {
  expect(await loadLogPreferences()).toEqual({ mode: 'voice', language: 'ja-JP', idleMinutes: 30, weightUnit: 'kg' });
});

test('subscribeWeightUnit notifies listeners on saveWeightUnit and saveUserPreferences until unsubscribed', async () => {
  const seen: string[] = [];
  const unsubscribe = subscribeWeightUnit((unit) => seen.push(unit));

  await saveWeightUnit('lb');
  await saveUserPreferences({ weightUnit: 'kg' });
  unsubscribe();
  await saveWeightUnit('lb');

  expect(seen).toEqual(['lb', 'kg']);
});

test('remembers the last mode, language, idle timeout, and weight unit', async () => {
  await saveLogMode('form');
  await saveSpeechLanguage('en-US');
  await saveIdleMinutes(60);
  await saveWeightUnit('lb');

  expect(await loadLogPreferences()).toEqual({ mode: 'form', language: 'en-US', idleMinutes: 60, weightUnit: 'lb' });
});

test('ignores unknown stored values', async () => {
  await AsyncStorage.setItem('roku-pack.logMode', 'chart');
  await AsyncStorage.setItem('roku-pack.speechLanguage', 'fr-FR');
  await AsyncStorage.setItem('roku-pack.idleTimeoutMinutes', '-5');
  await AsyncStorage.setItem('roku-pack.weightUnit', 'stones');

  expect(await loadLogPreferences()).toEqual({ mode: 'voice', language: 'ja-JP', idleMinutes: 30, weightUnit: 'kg' });
});

test('subscribeWeightUnit notifies listeners on saveWeightUnit and saveUserPreferences until unsubscribed', async () => {
  const seen: string[] = [];
  const unsubscribe = subscribeWeightUnit((unit) => seen.push(unit));

  await saveWeightUnit('lb');
  await saveUserPreferences({ weightUnit: 'kg' });
  unsubscribe();
  await saveWeightUnit('lb');

  expect(seen).toEqual(['lb', 'kg']);
});
