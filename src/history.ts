import type { Entry } from './entry';
import { formatShortDate } from './last-time';
import type { SheetSetRow } from './sheets-client';

export type HistoryItem = Entry & { waiting: boolean };
export type HistoryDay = { date: string; title: string; stats: string | null; items: HistoryItem[] };

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// "Today · Thu Dec 11", "Yesterday · Wed Dec 10", or "Mon Dec 8".
export function dayTitle(date: string, today: Date): string {
  const [year, month, day] = date.split('-').map(Number);
  const name = `${WEEKDAYS[new Date(year, month - 1, day).getDay()]} ${formatShortDate(date)}`;
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date === localDate(today)) return `Today · ${name}`;
  if (date === localDate(yesterday)) return `Yesterday · ${name}`;
  return name;
}

const plural = (n: number, word: string) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

// Form entries only: distinct exercises, sets, and total kg (kg × reps).
function dayStats(sets: { exercise: string; reps: number; weight_kg: number }[]): string | null {
  if (sets.length === 0) return null;
  const exercises = new Set(sets.map((s) => s.exercise.trim().toLowerCase())).size;
  const totalKg = sets.reduce((sum, s) => sum + s.reps * s.weight_kg, 0);
  return `${plural(exercises, 'exercise')} · ${plural(sets.length, 'set')} · ${totalKg.toLocaleString('en-US', { maximumFractionDigits: 1 })} kg`;
}

// A row with no readable time (e.g. typed in by hand) goes last.
const time = (e: Entry) => Date.parse(e.created_at) || -Infinity;

export function buildHistoryDays(waiting: Entry[], sheetRows: Entry[], sheetSets: SheetSetRow[], today: Date): HistoryDay[] {
  const waitingIds = new Set(waiting.map((e) => e.id));
  const items: HistoryItem[] = [
    ...waiting.map((e) => ({ ...e, waiting: true })),
    // An entry both in the sheet and still waiting shows once, as waiting.
    ...sheetRows.filter((e) => !waitingIds.has(e.id)).map((e) => ({ ...e, waiting: false })),
  ];
  const setsByEntry = new Map<string, SheetSetRow[]>();
  for (const row of sheetSets) setsByEntry.set(row.entry_id, [...(setsByEntry.get(row.entry_id) ?? []), row]);

  const byDate = new Map<string, HistoryItem[]>();
  for (const item of items) byDate.set(item.date, [...(byDate.get(item.date) ?? []), item]);

  const dates = [...byDate.keys()].sort((a, b) => (a === '' ? 1 : b === '' ? -1 : b.localeCompare(a)));
  return dates.map((date) => {
    const dayItems = byDate.get(date)!.sort((a, b) => time(b) - time(a));
    const sets = dayItems.flatMap((item) => item.sets ?? setsByEntry.get(item.id) ?? []);
    return { date, title: date ? dayTitle(date, today) : 'No date', stats: dayStats(sets), items: dayItems };
  });
}
