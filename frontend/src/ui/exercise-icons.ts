import type { ImageSourcePropType } from 'react-native';

import { categoryIcon } from '@/ui/category-icons';

const PUSH_UP_ICON: ImageSourcePropType = require('../../assets/exercises/push-up.jpg');

const EXERCISE_ICONS: Record<string, ImageSourcePropType> = {
  // 20 dedicated per-exercise pictograms
  'bulgarian split squat': require('../../assets/exercises/bulgarian-split-squat.jpg'),
  'cable fly': require('../../assets/exercises/cable-fly.jpg'),
  'calf raise': require('../../assets/exercises/calf-raise.jpg'),
  'chest press machine': require('../../assets/exercises/chest-press-machine.jpg'),
  crunch: require('../../assets/exercises/crunch.jpg'),
  deadlift: require('../../assets/exercises/deadlift.jpg'),
  dip: require('../../assets/exercises/dip.jpg'),
  'dumbbell curl': require('../../assets/exercises/dumbbell-curl.jpg'),
  'dumbbell fly': require('../../assets/exercises/dumbbell-fly.jpg'),
  'dumbbell shoulder press': require('../../assets/exercises/dumbbell-shoulder-press.jpg'),
  'hammer curl': require('../../assets/exercises/hammer-curl.jpg'),
  'incline bench press': require('../../assets/exercises/incline-bench-press.jpg'),
  'incline dumbbell press': require('../../assets/exercises/incline-dumbbell-press.jpg'),
  'lat pulldown': require('../../assets/exercises/lat-pulldown.jpg'),
  'leg curl': require('../../assets/exercises/leg-curl.jpg'),
  'leg extension': require('../../assets/exercises/leg-extension.jpg'),
  'leg press': require('../../assets/exercises/leg-press.jpg'),
  'pec fly': require('../../assets/exercises/pec-fly.jpg'),
  'push-up': PUSH_UP_ICON,
  'push up': PUSH_UP_ICON,
  'romanian deadlift': require('../../assets/exercises/romanian-deadlift.jpg'),

  // 7 exercises represented directly by existing category pictograms
  'bench press': categoryIcon('chest'),
  'pull-up': categoryIcon('back'),
  'pull up': categoryIcon('back'),
  squat: categoryIcon('legs'),
  'overhead press': categoryIcon('shoulders'),
  'barbell curl': categoryIcon('arms'),
  plank: categoryIcon('core'),
  running: categoryIcon('cardio'),
};

function normalizeExerciseName(name?: string): string {
  return (name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function exerciseIcon(name?: string, category?: string): ImageSourcePropType {
  const key = normalizeExerciseName(name);
  if (key && Object.prototype.hasOwnProperty.call(EXERCISE_ICONS, key)) {
    return EXERCISE_ICONS[key];
  }
  return categoryIcon(category ?? 'other');
}
