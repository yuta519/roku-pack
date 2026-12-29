import {
  computePetState,
  isPetSpecies,
  levelFromXp,
  PET_STARTERS,
  stageForLevel,
  validatePetName,
  workoutXp,
} from '@/domain/pet/pet';
import type { WorkoutCard } from '@/domain/workout/types';

function makeWorkout(date: string, setCount: number): Pick<WorkoutCard, 'date' | 'started_at' | 'sets'> {
  const sets = Array.from({ length: setCount }, (_, i) => ({
    exercise_id: 'ex1',
    exercise: 'Squat',
    category: 'legs',
    position: i + 1,
    reps: 8,
    weight_kg: 80,
  }));
  return { date, started_at: `${date}T12:00:00Z`, sets };
}

describe('pet domain', () => {
  test('PET_STARTERS defines shiba, bear, and cat with default names and emojis', () => {
    expect(PET_STARTERS.shiba).toMatchObject({ species: 'shiba', defaultName: 'Roku', emoji: '🐕' });
    expect(PET_STARTERS.bear).toMatchObject({ species: 'bear', defaultName: 'Kuma', emoji: '🐻' });
    expect(PET_STARTERS.cat).toMatchObject({ species: 'cat', defaultName: 'Mochi', emoji: '🐱' });
    expect(PET_STARTERS.tanuki).toMatchObject({ species: 'tanuki', defaultName: 'Ponta', emoji: '🦝' });
    expect(PET_STARTERS.shima_enaga).toMatchObject({ species: 'shima_enaga', defaultName: 'Yuki', emoji: '🐦' });
    expect(PET_STARTERS.snow_monkey).toMatchObject({ species: 'snow_monkey', defaultName: 'Kuri', emoji: '🐒' });
  });

  test('isPetSpecies accepts valid starter species and rejects missing/unknown values', () => {
    expect(isPetSpecies('shiba')).toBe(true);
    expect(isPetSpecies('bear')).toBe(true);
    expect(isPetSpecies('cat')).toBe(true);
    expect(isPetSpecies('capybara')).toBe(true);
    expect(isPetSpecies('red_panda')).toBe(true);
    expect(isPetSpecies('tanuki')).toBe(true);
    expect(isPetSpecies('shima_enaga')).toBe(true);
    expect(isPetSpecies('snow_monkey')).toBe(true);
    expect(isPetSpecies(undefined)).toBe(false);
    expect(isPetSpecies('')).toBe(false);
    expect(isPetSpecies('dragon')).toBe(false);
  });

  test('validatePetName trims and enforces 1..24 characters', () => {
    expect(validatePetName('  Roku  ')).toEqual({ ok: true, name: 'Roku' });
    expect(validatePetName('')).toEqual({ ok: false, error: 'Enter a pet name.' });
    expect(validatePetName('   ')).toEqual({ ok: false, error: 'Enter a pet name.' });
    expect(validatePetName('a'.repeat(24))).toEqual({ ok: true, name: 'a'.repeat(24) });
    expect(validatePetName('a'.repeat(25))).toEqual({
      ok: false,
      error: 'Pet name must be 24 characters or fewer.',
    });
  });

  test('workoutXp awards 50 + 5/set capped at +150, or 15 for voice-only', () => {
    expect(workoutXp(0)).toBe(15);
    expect(workoutXp(1)).toBe(55);
    expect(workoutXp(10)).toBe(100);
    expect(workoutXp(30)).toBe(200);
    expect(workoutXp(50)).toBe(200);
  });

  test('levelFromXp and stageForLevel follow 100 + (lvl-1)*50 curve', () => {
    expect(levelFromXp(0)).toEqual({ level: 1, xpInLevel: 0, xpToNext: 100 });
    expect(levelFromXp(99)).toEqual({ level: 1, xpInLevel: 99, xpToNext: 100 });
    expect(levelFromXp(100)).toEqual({ level: 2, xpInLevel: 0, xpToNext: 150 });
    expect(levelFromXp(250)).toEqual({ level: 3, xpInLevel: 0, xpToNext: 200 });

    expect(stageForLevel(1)).toBe('baby');
    expect(stageForLevel(2)).toBe('baby');
    expect(stageForLevel(3)).toBe('rookie');
    expect(stageForLevel(5)).toBe('rookie');
    expect(stageForLevel(6)).toBe('lifter');
    expect(stageForLevel(9)).toBe('lifter');
    expect(stageForLevel(10)).toBe('beast');
    expect(stageForLevel(14)).toBe('beast');
    expect(stageForLevel(15)).toBe('legend');
  });

  test('computePetState handles 0 workouts as sleepy baby at Lv 1', () => {
    const state = computePetState([], new Date('2026-12-24T12:00:00-05:00'));
    expect(state).toMatchObject({
      xp: 0,
      level: 1,
      xpInLevel: 0,
      xpToNext: 100,
      stage: 'baby',
      weeklyStreak: 0,
      mood: 'sleepy',
    });
    expect(state.message.length).toBeGreaterThan(0);
  });

  test('computePetState computes mood windows (0d hyped, 1-2d happy, 3-5d ready, 6+d sleepy)', () => {
    const now = new Date('2026-12-24T15:00:00-05:00');
    expect(computePetState([makeWorkout('2026-12-24', 5)], now).mood).toBe('hyped');
    expect(computePetState([makeWorkout('2026-12-23', 5)], now).mood).toBe('happy');
    expect(computePetState([makeWorkout('2026-12-22', 5)], now).mood).toBe('happy');
    expect(computePetState([makeWorkout('2026-12-21', 5)], now).mood).toBe('ready');
    expect(computePetState([makeWorkout('2026-12-19', 5)], now).mood).toBe('ready');
    expect(computePetState([makeWorkout('2026-12-18', 5)], now).mood).toBe('sleepy');
  });

  test('computePetState computes consecutive weeklyStreak', () => {
    const now = new Date('2026-12-24T15:00:00-05:00'); // Thursday of week 2026-12-21
    const workouts = [
      makeWorkout('2026-12-22', 10), // this week
      makeWorkout('2026-12-16', 10), // last week
      makeWorkout('2026-12-09', 10), // 2 weeks ago
      makeWorkout('2026-11-20', 10), // gap before
    ];
    const state = computePetState(workouts, now);
    expect(state.weeklyStreak).toBe(3);
    expect(state.xp).toBe(400); // 4 * (50 + 50)
    expect(state.level).toBe(3); // 100 + 150 = 250 -> Lv3 with 150/200
    expect(state.stage).toBe('rookie');
  });
});
