import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  loadLogPreferences,
  loadUserPreferences,
  saveIdleMinutes,
  saveLogMode,
  saveSpeechLanguage,
  saveUserPreferences,
  saveWeightUnit,
  subscribeIdleMinutes,
  subscribeWeightUnit,
} from '@/infra/log-preferences';
import { phoneSpeechLanguage } from '@/infra/speech';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/infra/speech', () => ({ phoneSpeechLanguage: jest.fn() }));

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(phoneSpeechLanguage).mockReturnValue('ja-JP');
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

test('the first time: Voice, in the phone language, kg unit', async () => {
  expect(await loadLogPreferences()).toEqual({ mode: 'voice', language: 'ja-JP', idleMinutes: 30, weightUnit: 'kg' });
});

test('subscribeIdleMinutes notifies listeners on saveIdleMinutes and saveUserPreferences until unsubscribed', async () => {
  const seen: number[] = [];
  const unsubscribe = subscribeIdleMinutes((mins) => seen.push(mins));

  await saveIdleMinutes(15);
  await saveUserPreferences({ idleMinutes: 0 });
  unsubscribe();
  await saveIdleMinutes(60);

  expect(seen).toEqual([15, 0]);
});

test('loadUserPreferences and saveUserPreferences persist both weightUnit and idleMinutes', async () => {
  expect(await loadUserPreferences()).toEqual({ weightUnit: 'kg', idleMinutes: 30 });

  await saveUserPreferences({ weightUnit: 'lb', idleMinutes: 60 });
  expect(await loadUserPreferences()).toEqual({ weightUnit: 'lb', idleMinutes: 60 });

  await saveUserPreferences({ idleMinutes: 0 });
  expect(await loadUserPreferences()).toEqual({ weightUnit: 'lb', idleMinutes: 0 });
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

test('subscribeIdleMinutes notifies listeners on saveIdleMinutes and saveUserPreferences until unsubscribed', async () => {
  const seen: number[] = [];
  const unsubscribe = subscribeIdleMinutes((mins) => seen.push(mins));

  await saveIdleMinutes(15);
  await saveUserPreferences({ idleMinutes: 0 });
  unsubscribe();
  await saveIdleMinutes(60);

  expect(seen).toEqual([15, 0]);
});

test('loadUserPreferences and saveUserPreferences persist both weightUnit and idleMinutes', async () => {
  expect(await loadUserPreferences()).toEqual({ weightUnit: 'kg', idleMinutes: 30 });

  await saveUserPreferences({ weightUnit: 'lb', idleMinutes: 60 });
  expect(await loadUserPreferences()).toEqual({ weightUnit: 'lb', idleMinutes: 60 });

  await saveUserPreferences({ idleMinutes: 0 });
  expect(await loadUserPreferences()).toEqual({ weightUnit: 'lb', idleMinutes: 0 });
});
