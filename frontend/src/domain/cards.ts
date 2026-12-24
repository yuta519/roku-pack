import type { CardSet, WorkoutCard } from '@/infra/api-client';
import { exerciseDisplayName } from '@/domain/exercises';
import type { SpeechLanguage } from '@/infra/speech';
import { formatShortDate } from '@/domain/last-time';
import { toDisplayWeight, type WeightUnit } from '@/domain/weight-unit';
import type { OutboxItem } from '@/infra/outbox';
import { localDate } from '@/domain/time';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n: number) => String(n).padStart(2, '0');

// "Today · 7:42 PM", "Yesterday · 8:05 AM", or "Tue Dec 8 · 12:30 PM", in the phone's time.
export function formatCardTime(startedAt: string, now: Date): string {
  const time = Date.parse(startedAt);
  if (!Number.isFinite(time)) return '';
  const at = new Date(time);
  const clock = `${at.getHours() % 12 || 12}:${pad(at.getMinutes())} ${at.getHours() < 12 ? 'AM' : 'PM'}`;
  const day = localDate(at);
  if (day === localDate(now)) return `Today · ${clock}`;
  if (day === localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return `Yesterday · ${clock}`;
  return `${WEEKDAYS[at.getDay()]} ${formatShortDate(day)} · ${clock}`;
}

// "42 min", "1 h 5 min", "2 h".
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export function workoutDuration(startedAt: string, finishedAt: string): string {
  const ms = Date.parse(finishedAt) - Date.parse(startedAt);
  return Number.isFinite(ms) ? formatMinutes(Math.max(0, Math.floor(ms / 60_000))) : '';
}

// Big numbers on the card. Null for a voice-only Workout.
export function cardStats(sets: CardSet[], unit: WeightUnit = 'kg'): { exercises: number; sets: number; kg: string } | null {
  if (sets.length === 0) return null;
  const total = sets.reduce((sum, s) => sum + s.reps * toDisplayWeight(s.weight_kg, unit), 0);
  return { exercises: new Set(sets.map((s) => s.exercise_id)).size, sets: sets.length, kg: total.toLocaleString('en-US', { maximumFractionDigits: 1 }) };
}

// "Squat 80 kg × 8, × 8 · 85 kg × 6": one line per exercise, in workout order; a repeated weight is not written again.
export function setLines(sets: CardSet[], language: SpeechLanguage = 'en-US', unit: WeightUnit = 'kg'): { exercise_id: string; exercise: string; detail: string }[] {
  const groups = new Map<string, { exercise: string; sets: CardSet[] }>();
  for (const s of [...sets].sort((a, b) => a.position - b.position)) {
    const group = groups.get(s.exercise_id) ?? { exercise: exerciseDisplayName({ name: s.exercise, name_ja: s.exercise_ja }, language), sets: [] };
    group.sets.push(s);
    groups.set(s.exercise_id, group);
  }
  return [...groups].map(([exercise_id, group]) => {
    let detail = '';
    let lastKg: number | null = null;
    for (const s of group.sets) {
      if (s.weight_kg === lastKg) {
        detail += `, × ${s.reps}`;
      } else {
        const label = s.weight_kg === 0 ? 'BW' : `${toDisplayWeight(s.weight_kg, unit)} ${unit}`;
        detail += `${detail ? ' · ' : ''}${label} × ${s.reps}`;
      }
      lastKg = s.weight_kg;
    }
    return { exercise_id, exercise: group.exercise, detail };
  });
}

export function formatSetWeight(weight: number): string {
  return Number.isFinite(weight) ? weight.toFixed(1) : '0.0';
}

// Grouped sets in workout order for set-per-row card rendering (no unit suffix; card header states the unit).
export function exerciseGroups(
  sets: CardSet[],
  language: SpeechLanguage = 'en-US',
  unit: WeightUnit = 'kg',
): { exercise_id: string; exercise: string; category: string; sets: { setNumber: number; reps: number; weight_kg: number; value: string }[] }[] {
  const groups = new Map<string, { exercise: string; category: string; sets: CardSet[] }>();
  for (const s of [...sets].sort((a, b) => a.position - b.position)) {
    const group = groups.get(s.exercise_id) ?? { exercise: exerciseDisplayName({ name: s.exercise, name_ja: s.exercise_ja }, language), category: s.category, sets: [] };
    group.sets.push(s);
    groups.set(s.exercise_id, group);
  }
  return [...groups].map(([exercise_id, group]) => ({
    exercise_id,
    exercise: group.exercise,
    category: group.category,
    sets: group.sets.map((s, index) => ({
      setNumber: index + 1,
      reps: s.reps,
      weight_kg: s.weight_kg,
      value: s.weight_kg === 0 ? `BW × ${s.reps}` : `${formatSetWeight(toDisplayWeight(s.weight_kg, unit))} × ${s.reps}`,
    })),
  }));
}

// For Copy on "Couldn't save".
export const workoutText = (card: WorkoutCard) =>
  [...setLines(card.sets).map((line) => `${line.exercise}: ${line.detail}`), ...card.voice_notes.map((n) => `🎙 ${n.text}`)].join('\n');

export function avatarInitial(name: string): string {
  const first = Array.from(name.trim())[0];
  return first ? first.toUpperCase() : '?';
}

// A stable colour per display name (the feed never gets emails).
export function avatarColorIndex(name: string, count: number): number {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return hash % count;
}

// A finished Workout still waiting to be sent, as History shows it.
export function cardFromQueued(item: Extract<OutboxItem, { kind: 'workout' }>): WorkoutCard {
  const { workout, exercises } = item;
  return {
    ...workout,
    sets: workout.sets.map((s) => ({
      ...s,
      exercise: exercises[s.exercise_id]?.name ?? 'Exercise',
      exercise_ja: exercises[s.exercise_id]?.name_ja,
      category: exercises[s.exercise_id]?.category ?? 'other',
    })),
  };
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

// "1 workout and 2 exercises waiting to sync", or null when nothing waits.
export function waitingText(items: { kind: 'workout' | 'exercise' }[]): string | null {
  const workouts = items.filter((i) => i.kind === 'workout').length;
  const exercises = items.length - workouts;
  const parts = [workouts && count(workouts, 'workout'), exercises && count(exercises, 'exercise')].filter(Boolean);
  return parts.length ? `${parts.join(' and ')} waiting to sync` : null;
}
