import {
  CATEGORY_FALLBACK_GUIDES,
  EXERCISE_GUIDES,
  getExerciseGuide,
  partnerCoachLine,
} from '@/domain/exercise-guides';

const ALL_PARTNER_SPECIES = ['shiba', 'bear', 'cat', 'fox', 'otter', 'owl'] as const;

const CANONICAL_EXERCISES = [
  'bench press',
  'incline bench press',
  'dumbbell press',
  'incline dumbbell press',
  'chest press machine',
  'dip',
  'cable fly',
  'dumbbell fly',
  'incline dumbbell fly',
  'pec fly',
  'push-up',
  'deadlift',
  'barbell row',
  'seated cable row',
  'dumbbell row',
  'pull-up',
  'lat pulldown',
  'face pull',
  'squat',
  'leg press',
  'bulgarian split squat',
  'romanian deadlift',
  'leg extension',
  'leg curl',
  'calf raise',
  'overhead press',
  'dumbbell shoulder press',
  'lateral raise',
  'rear delt fly',
  'barbell curl',
  'dumbbell curl',
  'hammer curl',
  'triceps pushdown',
  'skull crusher',
  'plank',
  'ab wheel rollout',
  'hanging leg raise',
  'crunch',
  'running',
  'cycling',
  'rowing',
  'stair climber',
] as const;

describe('exercise guides domain (#145)', () => {
  test('all 42 canonical exercises have dedicated EN and JA guides with muscles, steps, and tips', () => {
    expect(CANONICAL_EXERCISES).toHaveLength(42);
    for (const key of CANONICAL_EXERCISES) {
      const entry = EXERCISE_GUIDES[key];
      expect(entry).toBeDefined();
      for (const lang of ['en', 'ja'] as const) {
        const content = entry[lang];
        expect(content.primaryMuscles.length).toBeGreaterThan(0);
        expect(content.steps.length).toBe(3);
        expect(content.tips.length).toBe(2);
      }
    }
  });

  test('lookup is case-insensitive and trimmed', () => {
    const en = getExerciseGuide('  Bench PRESS  ', 'chest', 'en-US');
    const ja = getExerciseGuide('BENCH PRESS', 'chest', 'ja-JP');
    expect(en).toEqual(EXERCISE_GUIDES['bench press'].en);
    expect(ja).toEqual(EXERCISE_GUIDES['bench press'].ja);
  });

  test('custom or unknown exercises fall back cleanly by category in EN and JA', () => {
    for (const category of ['chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'cardio', 'other']) {
      expect(getExerciseGuide('My Custom Exercise', category, 'en-US')).toEqual(
        CATEGORY_FALLBACK_GUIDES[category].en,
      );
      expect(getExerciseGuide('カスタム種目', category, 'ja-JP')).toEqual(
        CATEGORY_FALLBACK_GUIDES[category].ja,
      );
    }
    expect(getExerciseGuide('Mystery Move', 'unknown', 'en-US')).toEqual(
      CATEGORY_FALLBACK_GUIDES.other.en,
    );
  });

  test('partnerCoachLine returns distinct personality lines for all 6 species in EN and JA', () => {
    const enLines = new Set<string>();
    const jaLines = new Set<string>();
    for (const species of ALL_PARTNER_SPECIES) {
      const en = partnerCoachLine({
        partnerName: 'Roku',
        species,
        exerciseName: 'Bench Press',
        language: 'en-US',
      });
      const ja = partnerCoachLine({
        partnerName: 'Roku',
        species,
        exerciseName: 'ベンチプレス',
        language: 'ja-JP',
      });
      expect(en).toContain('Roku');
      expect(en).toContain('Bench Press');
      expect(ja).toContain('Roku');
      expect(ja).toContain('ベンチプレス');
      enLines.add(en);
      jaLines.add(ja);
    }
    expect(enLines.size).toBe(6);
    expect(jaLines.size).toBe(6);
  });
});
