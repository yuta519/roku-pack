import type { PetSpecies } from '@/domain/pet/pet';
import type { SpeechLanguage } from '@/infra/speech';

import { CATEGORY_FALLBACK_GUIDES_EN, EXERCISE_GUIDES_EN, PARTNER_COACH_LINES_EN } from './en';
import { CATEGORY_FALLBACK_GUIDES_JA, EXERCISE_GUIDES_JA, PARTNER_COACH_LINES_JA } from './ja';
import type { ExerciseGuideContent } from './types';

export {
  CATEGORY_FALLBACK_GUIDES_EN,
  EXERCISE_GUIDES_EN,
  PARTNER_COACH_LINES_EN,
} from './en';
export {
  CATEGORY_FALLBACK_GUIDES_JA,
  EXERCISE_GUIDES_JA,
  PARTNER_COACH_LINES_JA,
} from './ja';
export type { ExerciseGuideContent } from './types';

function normalizeGuideKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[-\s]+/g, ' ');
}

const NORMALIZED_GUIDES_EN: Record<string, ExerciseGuideContent> = Object.fromEntries(
  Object.entries(EXERCISE_GUIDES_EN).map(([k, v]) => [normalizeGuideKey(k), v]),
);

const NORMALIZED_GUIDES_JA: Record<string, ExerciseGuideContent> = Object.fromEntries(
  Object.entries(EXERCISE_GUIDES_JA).map(([k, v]) => [normalizeGuideKey(k), v]),
);

export function getExerciseGuide(name: string, category: string, language: SpeechLanguage): ExerciseGuideContent {
  const key = normalizeGuideKey(name);
  const cat = category.trim().toLowerCase();
  if (language === 'ja-JP') {
    return NORMALIZED_GUIDES_JA[key] ?? CATEGORY_FALLBACK_GUIDES_JA[cat] ?? CATEGORY_FALLBACK_GUIDES_JA.other;
  }
  return NORMALIZED_GUIDES_EN[key] ?? CATEGORY_FALLBACK_GUIDES_EN[cat] ?? CATEGORY_FALLBACK_GUIDES_EN.other;
}

export function partnerCoachLine(opts: {
  partnerName: string;
  species: PetSpecies | string;
  exerciseName: string;
  language: SpeechLanguage;
}): string {
  const { partnerName, species, exerciseName, language } = opts;
  const table = language === 'ja-JP' ? PARTNER_COACH_LINES_JA : PARTNER_COACH_LINES_EN;
  const template = table[species] ?? table.shiba;
  return template.replace(/\{exerciseName\}/g, exerciseName).replace(/\{partnerName\}/g, partnerName);
}
