import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  clearDrafts,
  draftStorageKey,
  parseFormDraft,
  parseTextDraft,
  parseVoiceDraft,
  serializeFormDraft,
  serializeTextDraft,
  serializeVoiceDraft,
} from '@/features/log/draft-storage';
import { newLine } from '@/features/log/voice-lines';
import { emptyExercise } from '@/features/log/workout-form';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

test('voice draft round-trips; empty or malformed drafts restore nothing', () => {
  const lines = [newLine('bench 135 lb 10 reps'), newLine('squat 225 lb 10 reps')];
  expect(parseVoiceDraft(serializeVoiceDraft(lines)!)!.map((l) => l.text)).toEqual([
    'bench 135 lb 10 reps',
    'squat 225 lb 10 reps',
  ]);
  expect(serializeVoiceDraft([newLine('  ')])).toBeNull();
  expect(parseVoiceDraft('not json')).toBeNull();
  expect(parseVoiceDraft(JSON.stringify([42]))).toBeNull();
  expect(parseVoiceDraft(JSON.stringify(['x'.repeat(2001)]))).toBeNull();
});

test('text draft round-trips; blank or oversized restores nothing', () => {
  expect(parseTextDraft(serializeTextDraft('bench 60 kilo 10 reps')!)).toBe('bench 60 kilo 10 reps');
  expect(serializeTextDraft('  ')).toBeNull();
  expect(parseTextDraft('x'.repeat(2001))).toBeNull();
});

test('form draft round-trips with fresh card ids; malformed restores nothing', () => {
  const card = {
    ...emptyExercise(),
    category: 'legs' as const,
    exercise: { id: 'squat-id', name: 'Squat', category: 'legs' as const },
    sets: [{ reps: '10', kg: '100' }],
  };
  const restored = parseFormDraft(serializeFormDraft([card])!)!;
  expect(restored).toHaveLength(1);
  expect(restored[0]).toMatchObject({
    category: 'legs',
    exercise: { id: 'squat-id', name: 'Squat' },
    sets: [{ reps: '10', kg: '100' }],
  });
  expect(restored[0].id).not.toBe(card.id);
  expect(serializeFormDraft([emptyExercise()])).toBeNull();
  expect(parseFormDraft('[{"sets":[{"reps":10,"kg":"100"}]}]')).toBeNull();
  expect(parseFormDraft('[{"category":"nope","exercise":null,"sets":[{"reps":"10","kg":"100"}]}]')).not.toBeNull();
});

test('draft keys are scoped to account and workout; clearDrafts removes all three', async () => {
  expect(draftStorageKey('a', 'w1', 'voice')).not.toBe(draftStorageKey('b', 'w1', 'voice'));
  expect(draftStorageKey('a', 'w1', 'voice')).not.toBe(draftStorageKey('a', 'w2', 'voice'));
  for (const kind of ['voice', 'form', 'text'] as const)
    await AsyncStorage.setItem(draftStorageKey('a', 'w1', kind), 'x');
  await clearDrafts('a', 'w1');
  for (const kind of ['voice', 'form', 'text'] as const)
    expect(await AsyncStorage.getItem(draftStorageKey('a', 'w1', kind))).toBeNull();
});
