import type { ImageSourcePropType } from 'react-native';

import { categoryIcon } from '@/ui/category-icons';

const CHEST_SUPPORTED_ROW_ICON: ImageSourcePropType = require('../../assets/exercises/chest-supported-row.jpg');
const CHIN_UP_ICON: ImageSourcePropType = require('../../assets/exercises/chin-up.jpg');
const PUSH_UP_ICON: ImageSourcePropType = require('../../assets/exercises/push-up.jpg');
export const DEFAULT_EXERCISE_ICON: ImageSourcePropType = require('../../assets/exercises/default.jpg');

const EXERCISE_ICONS: Record<string, ImageSourcePropType> = {
  // 40 dedicated per-exercise pictograms
  'ab wheel rollout': require('../../assets/exercises/ab-wheel-rollout.jpg'),
  'barbell row': require('../../assets/exercises/barbell-row.jpg'),
  'bulgarian split squat': require('../../assets/exercises/bulgarian-split-squat.jpg'),
  'cable fly': require('../../assets/exercises/cable-fly.jpg'),
  'calf raise': require('../../assets/exercises/calf-raise.jpg'),
  'chest press machine': require('../../assets/exercises/chest-press-machine.jpg'),
  'chest-supported row': CHEST_SUPPORTED_ROW_ICON,
  'chest supported row': CHEST_SUPPORTED_ROW_ICON,
  'chin-up': CHIN_UP_ICON,
  'chin up': CHIN_UP_ICON,
  crunch: require('../../assets/exercises/crunch.jpg'),
  cycling: require('../../assets/exercises/cycling.jpg'),
  deadlift: require('../../assets/exercises/deadlift.jpg'),
  dip: require('../../assets/exercises/dip.jpg'),
  'dumbbell curl': require('../../assets/exercises/dumbbell-curl.jpg'),
  'dumbbell fly': require('../../assets/exercises/dumbbell-fly.jpg'),
  'dumbbell press': require('../../assets/exercises/dumbbell-press.jpg'),
  'dumbbell row': require('../../assets/exercises/dumbbell-row.jpg'),
  'dumbbell shoulder press': require('../../assets/exercises/dumbbell-shoulder-press.jpg'),
  'face pull': require('../../assets/exercises/face-pull.jpg'),
  'hammer curl': require('../../assets/exercises/hammer-curl.jpg'),
  'hanging leg raise': require('../../assets/exercises/hanging-leg-raise.jpg'),
  'incline bench press': require('../../assets/exercises/incline-bench-press.jpg'),
  'incline dumbbell curl': require('../../assets/exercises/incline-dumbbell-curl.jpg'),
  'incline dumbbell fly': require('../../assets/exercises/incline-dumbbell-fly.jpg'),
  'incline dumbbell press': require('../../assets/exercises/incline-dumbbell-press.jpg'),
  'lat pulldown': require('../../assets/exercises/lat-pulldown.jpg'),
  'lateral raise': require('../../assets/exercises/lateral-raise.jpg'),
  'leg curl': require('../../assets/exercises/leg-curl.jpg'),
  'leg extension': require('../../assets/exercises/leg-extension.jpg'),
  'leg press': require('../../assets/exercises/leg-press.jpg'),
  'mid row': require('../../assets/exercises/mid-row.jpg'),
  'pec fly': require('../../assets/exercises/pec-fly.jpg'),
  'push-up': PUSH_UP_ICON,
  'push up': PUSH_UP_ICON,
  'rear delt fly': require('../../assets/exercises/rear-delt-fly.jpg'),
  'romanian deadlift': require('../../assets/exercises/romanian-deadlift.jpg'),
  rowing: require('../../assets/exercises/rowing.jpg'),
  'seated cable row': require('../../assets/exercises/seated-cable-row.jpg'),
  'skull crusher': require('../../assets/exercises/skull-crusher.jpg'),
  'smith machine squat': require('../../assets/exercises/smith-machine-squat.jpg'),
  'stair climber': require('../../assets/exercises/stair-climber.jpg'),
  'triceps pushdown': require('../../assets/exercises/triceps-pushdown.jpg'),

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

export function exerciseIcon(name?: string, _category?: string): ImageSourcePropType {
  const key = normalizeExerciseName(name);
  if (key && Object.hasOwn(EXERCISE_ICONS, key)) {
    return EXERCISE_ICONS[key];
  }
  return DEFAULT_EXERCISE_ICON;
}
