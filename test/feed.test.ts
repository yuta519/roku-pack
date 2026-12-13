import { avatarColorIndex, avatarInitial, feedStats, formatFeedTime, setLines } from '../src/feed';

const today = new Date(2025, 11, 11, 21, 0, 0); // Thu Dec 11 2025, 9 pm local

test.each([
  ['2025-12-11T19:42:00', 'Today · 7:42 PM'],
  ['2025-12-11T00:05:00', 'Today · 12:05 AM'],
  ['2025-12-10T20:05:00', 'Yesterday · 8:05 PM'],
  ['2025-12-08T12:30:00', 'Mon Dec 8 · 12:30 PM'],
])('the time %s reads "%s"', (localTime, text) => {
  expect(formatFeedTime(new Date(localTime).toISOString(), today)).toBe(text);
});

test('an unreadable time reads as nothing rather than breaking the card', () => {
  expect(formatFeedTime('', today)).toBe('');
});

const sets = [
  { exercise: 'Bench press', set: 1, reps: 10, weight_kg: 62.5 },
  { exercise: 'Bench press', set: 2, reps: 8, weight_kg: 62.5 },
  { exercise: 'Squat', set: 1, reps: 8, weight_kg: 80 },
  { exercise: 'squat ', set: 2, reps: 8, weight_kg: 80 },
  { exercise: 'Squat', set: 3, reps: 6, weight_kg: 85 },
];

test('stats: distinct exercises, sets, and kg × reps', () => {
  expect(feedStats(sets)).toEqual({ exercises: 2, sets: 5, kg: '2,915' });
  expect(feedStats([])).toBeNull();
});

test('set lines merge repeats of the same weight, as on the approved card', () => {
  expect(setLines(sets)).toEqual([
    { exercise: 'Bench press', detail: '62.5 kg × 10, × 8' },
    { exercise: 'Squat', detail: '80 kg × 8, × 8 · 85 kg × 6' },
  ]);
});

test('set lines follow the set number, not the order sent', () => {
  expect(setLines([sets[1], sets[0]])).toEqual([{ exercise: 'Bench press', detail: '62.5 kg × 10, × 8' }]);
});

test('the avatar shows the first letter, Y for you, and works for Japanese names', () => {
  expect(avatarInitial('kai (demo)', false)).toBe('K');
  expect(avatarInitial('Anyone', true)).toBe('Y');
  expect(avatarInitial('澪', false)).toBe('澪');
  expect(avatarInitial('', false)).toBe('?');
});

test('the same name always gets the same avatar colour', () => {
  expect(avatarColorIndex('Kai (demo)', 5)).toBe(avatarColorIndex('Kai (demo)', 5));
  expect(avatarColorIndex('Kai (demo)', 5)).toBeGreaterThanOrEqual(0);
  expect(avatarColorIndex('Kai (demo)', 5)).toBeLessThan(5);
});
