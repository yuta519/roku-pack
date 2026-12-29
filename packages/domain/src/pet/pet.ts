import { localDate } from '../time';
import type { WorkoutCard } from '../workout/types';
import type { PartnerSkinId } from './skins';

export type PetSpecies =
  | 'shiba'
  | 'bear'
  | 'cat'
  | 'fox'
  | 'otter'
  | 'owl'
  | 'capybara'
  | 'red_panda'
  | 'tanuki'
  | 'shima_enaga'
  | 'snow_monkey';
export type PetProfile = { species: PetSpecies; name: string; skin?: PartnerSkinId };
export type PetStage = 'baby' | 'rookie' | 'lifter' | 'beast' | 'legend';
export type PetMood = 'hyped' | 'happy' | 'ready' | 'sleepy';

export type PetStarter = {
  species: PetSpecies;
  label: string;
  defaultName: string;
  emoji: string;
};

export const PET_SPECIES_LIST: readonly PetSpecies[] = [
  'shiba',
  'bear',
  'cat',
  'fox',
  'otter',
  'owl',
  'capybara',
  'red_panda',
  'tanuki',
  'shima_enaga',
  'snow_monkey',
] as const;

export const PET_STARTERS: Record<PetSpecies, PetStarter> = {
  shiba: { species: 'shiba', label: 'Shiba', defaultName: 'Roku', emoji: '🐕' },
  bear: { species: 'bear', label: 'Bear', defaultName: 'Kuma', emoji: '🐻' },
  cat: { species: 'cat', label: 'Cat', defaultName: 'Mochi', emoji: '🐱' },
  fox: { species: 'fox', label: 'Fox', defaultName: 'Kitsune', emoji: '🦊' },
  otter: { species: 'otter', label: 'Otter', defaultName: 'Kawa', emoji: '🦦' },
  owl: { species: 'owl', label: 'Owl', defaultName: 'Fuku', emoji: '🦉' },
  capybara: { species: 'capybara', label: 'Capybara', defaultName: 'Yuzu', emoji: '🦫' },
  red_panda: { species: 'red_panda', label: 'Red Panda', defaultName: 'Sora', emoji: '🐼' },
  tanuki: { species: 'tanuki', label: 'Tanuki', defaultName: 'Ponta', emoji: '🦝' },
  shima_enaga: { species: 'shima_enaga', label: 'Shima-enaga', defaultName: 'Yuki', emoji: '🐦' },
  snow_monkey: { species: 'snow_monkey', label: 'Snow Monkey', defaultName: 'Kuri', emoji: '🐒' },
};

export const PET_STAGE_META: Record<PetStage, { label: string; badge: string }> = {
  baby: { label: 'Baby', badge: '🌱 Baby' },
  rookie: { label: 'Rookie', badge: '⭐ Rookie' },
  lifter: { label: 'Lifter', badge: '💪 Lifter' },
  beast: { label: 'Beast', badge: '🔥 Beast' },
  legend: { label: 'Legend', badge: '👑 Legend' },
};

export const MAX_PET_NAME_CHARS = 24;

export type PetState = {
  xp: number;
  level: number;
  xpInLevel: number;
  xpToNext: number;
  stage: PetStage;
  weeklyStreak: number;
  mood: PetMood;
  message: string;
};

export function isPetSpecies(value: unknown): value is PetSpecies {
  return (
    value === 'shiba' ||
    value === 'bear' ||
    value === 'cat' ||
    value === 'fox' ||
    value === 'otter' ||
    value === 'owl' ||
    value === 'capybara' ||
    value === 'red_panda' ||
    value === 'tanuki' ||
    value === 'shima_enaga' ||
    value === 'snow_monkey'
  );
}

export function validatePetName(raw: string): { ok: true; name: string } | { ok: false; error: string } {
  const name = raw.trim();
  if (name.length < 1) {
    return { ok: false, error: 'Enter a pet name.' };
  }
  if (name.length > MAX_PET_NAME_CHARS) {
    return { ok: false, error: `Pet name must be ${MAX_PET_NAME_CHARS} characters or fewer.` };
  }
  return { ok: true, name };
}

export function workoutXp(setCount: number): number {
  return setCount > 0 ? 50 + Math.min(150, setCount * 5) : 15;
}

export function xpNeededForLevel(level: number): number {
  return 100 + Math.max(0, level - 1) * 50;
}

export function levelFromXp(xp: number): { level: number; xpInLevel: number; xpToNext: number } {
  let level = 1;
  let remaining = Math.max(0, Math.floor(xp));
  while (true) {
    const needed = xpNeededForLevel(level);
    if (remaining < needed) {
      return { level, xpInLevel: remaining, xpToNext: needed };
    }
    remaining -= needed;
    level += 1;
  }
}

export function stageForLevel(level: number): PetStage {
  if (level <= 2) return 'baby';
  if (level <= 5) return 'rookie';
  if (level <= 9) return 'lifter';
  if (level <= 14) return 'beast';
  return 'legend';
}

function parseCalendarDateMs(dateStr: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return null;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function workoutDateStr(w: Pick<WorkoutCard, 'date' | 'started_at'>): string | null {
  if (w.date && /^\d{4}-\d{2}-\d{2}$/.test(w.date)) return w.date;
  const parsed = Date.parse(w.started_at);
  if (!Number.isFinite(parsed)) return null;
  return localDate(new Date(parsed));
}

// Monday-based week start in UTC epoch ms for a YYYY-MM-DD calendar date.
function weekStartMs(dateStr: string): number | null {
  const ms = parseCalendarDateMs(dateStr);
  if (ms === null) return null;
  const day = new Date(ms).getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMon = (day + 6) % 7;
  return ms - diffToMon * 86_400_000;
}

export function computeWeeklyStreak(dates: string[], now: Date): number {
  const weeks = new Set<number>();
  for (const d of dates) {
    const w = weekStartMs(d);
    if (w !== null) weeks.add(w);
  }
  const todayWeek = weekStartMs(localDate(now));
  if (todayWeek === null) return 0;

  const WEEK_MS = 7 * 86_400_000;
  let cursor = weeks.has(todayWeek) ? todayWeek : todayWeek - WEEK_MS;
  if (!weeks.has(cursor)) return 0;

  let streak = 0;
  while (weeks.has(cursor)) {
    streak += 1;
    cursor -= WEEK_MS;
  }
  return streak;
}

const MOOD_MESSAGES: Record<PetMood, string> = {
  hyped: 'Crushed it today! Energy is through the roof!',
  happy: 'Great momentum! Ready when you are.',
  ready: 'Rested up and ready for a session!',
  sleepy: 'Zzz… A workout will wake me right up!',
};

export function computeMood(latestDateStr: string | null, now: Date): PetMood {
  if (!latestDateStr) return 'sleepy';
  const latestMs = parseCalendarDateMs(latestDateStr);
  const todayMs = parseCalendarDateMs(localDate(now));
  if (latestMs === null || todayMs === null) return 'sleepy';
  const daysSince = Math.max(0, Math.round((todayMs - latestMs) / 86_400_000));
  if (daysSince === 0) return 'hyped';
  if (daysSince <= 2) return 'happy';
  if (daysSince <= 5) return 'ready';
  return 'sleepy';
}

export function computePetState(
  workouts: Pick<WorkoutCard, 'date' | 'started_at' | 'sets'>[],
  now: Date = new Date(),
): PetState {
  let xp = 0;
  const dates: string[] = [];
  let latestDate: string | null = null;

  for (const w of workouts) {
    xp += workoutXp(w.sets.length);
    const d = workoutDateStr(w);
    if (d) {
      dates.push(d);
      if (latestDate === null || d > latestDate) latestDate = d;
    }
  }

  const { level, xpInLevel, xpToNext } = levelFromXp(xp);
  const stage = stageForLevel(level);
  const weeklyStreak = computeWeeklyStreak(dates, now);
  const mood = computeMood(latestDate, now);

  return {
    xp,
    level,
    xpInLevel,
    xpToNext,
    stage,
    weeklyStreak,
    mood,
    message: MOOD_MESSAGES[mood],
  };
}
