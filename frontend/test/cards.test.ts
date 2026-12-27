import type { CardSet, WorkoutCard } from '@/infra/api-client';
import {
  avatarColorIndex,
  avatarInitial,
  cardStats,
  exerciseGroups,
  formatCardTime,
  formatMinutes,
  formatSetWeight,
  setLines,
  waitingText,
  workoutDuration,
  workoutText,
} from '@/ui/cards';

const s = (exercise_id: string, exercise: string, position: number, reps: number, weight_kg: number): CardSet => ({
  exercise_id,
  exercise,
  category: 'chest',
  position,
  reps,
  weight_kg,
});
const SETS = [
  s('sq', 'Squat', 2, 8, 80),
  s('b', 'Bench press', 1, 10, 62.5),
  s('sq', 'Squat', 4, 6, 85),
  s('sq', 'Squat', 3, 8, 80),
  s('b', 'Bench press', 5, 8, 62.5),
];

test('stats: distinct exercises, sets, and total kg (reps × kg); none for a voice-only Workout', () => {
  expect(cardStats(SETS)).toEqual({ exercises: 2, sets: 5, kg: '2,915' });
  expect(cardStats([])).toBeNull();
});

test('set lines: grouped by exercise in workout order, sets in position order, a repeated weight not written again', () => {
  expect(setLines(SETS)).toEqual([
    { exercise_id: 'b', exercise: 'Bench press', detail: '62.5 kg × 10, × 8' },
    { exercise_id: 'sq', exercise: 'Squat', detail: '80 kg × 8, × 8 · 85 kg × 6' },
  ]);
});

test('set lines: formats bodyweight as BW and converts to lb when selected', () => {
  const mixed = [s('pu', 'Pull-up', 1, 12, 0), s('pu', 'Pull-up', 2, 10, 0), s('bp', 'Bench press', 3, 5, 61.2)];
  expect(setLines(mixed, 'en-US', 'kg')).toEqual([
    { exercise_id: 'pu', exercise: 'Pull-up', detail: 'BW × 12, × 10' },
    { exercise_id: 'bp', exercise: 'Bench press', detail: '61.2 kg × 5' },
  ]);
  expect(setLines(mixed, 'en-US', 'lb')).toEqual([
    { exercise_id: 'pu', exercise: 'Pull-up', detail: 'BW × 12, × 10' },
    { exercise_id: 'bp', exercise: 'Bench press', detail: '134.9 lb × 5' },
  ]);
  expect(cardStats([s('bp', 'Bench press', 1, 5, 61.2)], 'lb')).toEqual({ exercises: 1, sets: 1, kg: '674.5' });
});

describe('exerciseGroups', () => {
  test('groups sets by exercise in workout order with 1-based setNumber', () => {
    expect(exerciseGroups(SETS)).toEqual([
      {
        exercise_id: 'b',
        exercise: 'Bench press',
        exerciseName: 'Bench press',
        category: 'chest',
        sets: [
          { setNumber: 1, reps: 10, weight_kg: 62.5, value: '62.5 × 10' },
          { setNumber: 2, reps: 8, weight_kg: 62.5, value: '62.5 × 8' },
        ],
      },
      {
        exercise_id: 'sq',
        exercise: 'Squat',
        exerciseName: 'Squat',
        category: 'chest',
        sets: [
          { setNumber: 1, reps: 8, weight_kg: 80, value: '80.0 × 8' },
          { setNumber: 2, reps: 8, weight_kg: 80, value: '80.0 × 8' },
          { setNumber: 3, reps: 6, weight_kg: 85, value: '85.0 × 6' },
        ],
      },
    ]);
  });

  test('formats weights to one decimal place without kg suffix', () => {
    expect(formatSetWeight(79.4)).toBe('79.4');
    expect(formatSetWeight(75)).toBe('75.0');
    const sets = [s('bp', 'Bench press', 1, 6, 79.4), s('bp', 'Bench press', 2, 8, 75)];
    expect(exerciseGroups(sets)[0].sets.map((set) => set.value)).toEqual(['79.4 × 6', '75.0 × 8']);
  });

  test('renders bodyweight sets (weight_kg === 0) as BW × <reps>', () => {
    const sets = [s('pu', 'Pull-up', 1, 12, 0), s('pu', 'Pull-up', 2, 10, 0)];
    expect(exerciseGroups(sets)).toEqual([
      {
        exercise_id: 'pu',
        exercise: 'Pull-up',
        exerciseName: 'Pull-up',
        category: 'chest',
        sets: [
          { setNumber: 1, reps: 12, weight_kg: 0, value: 'BW × 12' },
          { setNumber: 2, reps: 10, weight_kg: 0, value: 'BW × 10' },
        ],
      },
    ]);
  });

  test('respects ja-JP language via exerciseDisplayName', () => {
    const jaSets: CardSet[] = [{ ...s('sq', 'Squat', 1, 8, 80), exercise_ja: 'スクワット' }];
    expect(exerciseGroups(jaSets, 'ja-JP')).toEqual([
      {
        exercise_id: 'sq',
        exercise: 'スクワット',
        exerciseName: 'Squat',
        category: 'chest',
        sets: [{ setNumber: 1, reps: 8, weight_kg: 80, value: '80.0 × 8' }],
      },
    ]);
  });
});

test('the start time: today, yesterday, or the weekday and date, in the phone time', () => {
  // The test script sets TZ=America/Toronto.
  const now = new Date('2026-12-15T23:00:00Z');

  expect(formatCardTime('2026-12-15T19:42:00-05:00', now)).toBe('Today · 7:42 PM');
  expect(formatCardTime('2026-12-14T08:05:00-05:00', now)).toBe('Yesterday · 8:05 AM');
  expect(formatCardTime('2026-12-08T12:30:00-05:00', now)).toBe('Tue Dec 8 · 12:30 PM');
  expect(formatCardTime('soon', now)).toBe('');
});

test('durations: minutes, then hours and minutes', () => {
  expect(workoutDuration('2026-12-15T13:00:00-05:00', '2026-12-15T13:42:30-05:00')).toBe('42 min');
  expect(workoutDuration('2026-12-15T13:00:00-05:00', '2026-12-15T14:05:00-05:00')).toBe('1 h 5 min');
  expect(workoutDuration('2026-12-15T13:00:00-05:00', '2026-12-15T15:00:00-05:00')).toBe('2 h');
  expect(workoutDuration('x', 'y')).toBe('');
  expect(formatMinutes(0)).toBe('0 min');
});

test('a Workout as plain text, for Copy', () => {
  const card: WorkoutCard = {
    id: 'w',
    date: '2026-12-15',
    started_at: '2026-12-15T13:00:00-05:00',
    finished_at: '2026-12-15T14:00:00-05:00',
    sets: SETS,
    voice_notes: [{ text: 'felt strong', created_at: '2026-12-15T13:30:00-05:00' }],
  };

  expect(workoutText(card)).toBe('Bench press: 62.5 kg × 10, × 8\nSquat: 80 kg × 8, × 8 · 85 kg × 6\n🎙 felt strong');
});

test('avatars: the first letter, and a stable colour per name', () => {
  expect(avatarInitial('mio (demo)')).toBe('M');
  expect(avatarInitial('  ')).toBe('?');
  expect(avatarColorIndex('Kai (demo)', 6)).toBe(avatarColorIndex('Kai (demo)', 6));
});

test('what is waiting to sync, by kind', () => {
  const workout = { kind: 'workout' } as const;
  const exercise = { kind: 'exercise' } as const;

  expect(waitingText([])).toBeNull();
  expect(waitingText([workout])).toBe('1 workout waiting to sync');
  expect(waitingText([workout, workout])).toBe('2 workouts waiting to sync');
  expect(waitingText([exercise])).toBe('1 exercise waiting to sync');
  expect(waitingText([workout, exercise, exercise])).toBe('1 workout and 2 exercises waiting to sync');
});
