// Month grid for the History calendar: weeks starting Sunday, blank cells padding the ends.
export type CalendarCell = { date: string; day: number; active: boolean; today: boolean } | null;

const pad = (n: number) => String(n).padStart(2, '0');
export const monthKey = (year: number, month: number) => `${year}-${pad(month + 1)}`;

// month is 0-based, like Date. activeDates and today are "2026-12-19" local dates.
export function monthCells(
  year: number,
  month: number,
  activeDates: ReadonlySet<string>,
  today: string,
): CalendarCell[] {
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: CalendarCell[] = Array.from({ length: firstWeekday }, () => null);
  for (let day = 1; day <= daysInMonth; day++) {
    const date = `${monthKey(year, month)}-${pad(day)}`;
    cells.push({ date, day, active: activeDates.has(date), today: date === today });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export const shiftMonth = (year: number, month: number, delta: number) => {
  const shifted = new Date(year, month + delta, 1);
  return { year: shifted.getFullYear(), month: shifted.getMonth() };
};

export const monthTitle = (year: number, month: number) =>
  new Date(year, month, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
