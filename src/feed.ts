import type { SetRow } from './entry';
import { formatShortDate } from './last-time';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// "Today · 7:42 PM", "Yesterday · 8:05 PM", or "Mon Dec 8 · 7:30 PM", in the phone's time.
export function formatFeedTime(createdAt: string, now: Date): string {
  const time = Date.parse(createdAt);
  if (!Number.isFinite(time)) return '';
  const at = new Date(time);
  const hours = at.getHours() % 12 || 12;
  const clock = `${hours}:${pad(at.getMinutes())} ${at.getHours() < 12 ? 'AM' : 'PM'}`;
  const day = localDate(at);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (day === localDate(now)) return `Today · ${clock}`;
  if (day === localDate(yesterday)) return `Yesterday · ${clock}`;
  return `${WEEKDAYS[at.getDay()]} ${formatShortDate(day)} · ${clock}`;
}

const key = (name: string) => name.trim().toLowerCase();

// Big numbers on the card. Null for a voice note.
export function feedStats(sets: SetRow[]): { exercises: number; sets: number; kg: string } | null {
  if (sets.length === 0) return null;
  const kg = sets.reduce((sum, s) => sum + s.reps * s.weight_kg, 0);
  return {
    exercises: new Set(sets.map((s) => key(s.exercise))).size,
    sets: sets.length,
    kg: kg.toLocaleString('en-US', { maximumFractionDigits: 1 }),
  };
}

// "Squat 80 kg × 8, × 8 · 85 kg × 6": one line per exercise, by set number; a repeated weight is not written again.
export function setLines(sets: SetRow[]): { exercise: string; detail: string }[] {
  const groups = new Map<string, { exercise: string; sets: SetRow[] }>();
  for (const s of sets) {
    const group = groups.get(key(s.exercise)) ?? { exercise: s.exercise.trim(), sets: [] };
    group.sets.push(s);
    groups.set(key(s.exercise), group);
  }
  return [...groups.values()].map(({ exercise, sets: groupSets }) => {
    let detail = '';
    let lastKg: number | null = null;
    for (const s of [...groupSets].sort((a, b) => a.set - b.set)) {
      if (s.weight_kg === lastKg) detail += `, × ${s.reps}`;
      else detail += `${detail ? ' · ' : ''}${s.weight_kg} kg × ${s.reps}`;
      lastKg = s.weight_kg;
    }
    return { exercise, detail };
  });
}

export function avatarInitial(author: string, isYou: boolean): string {
  if (isYou) return 'Y';
  const first = Array.from(author.trim())[0];
  return first ? first.toUpperCase() : '?';
}

// A stable colour per display name (the feed never gets emails).
export function avatarColorIndex(author: string, count: number): number {
  let hash = 0;
  for (const ch of author) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return hash % count;
}
