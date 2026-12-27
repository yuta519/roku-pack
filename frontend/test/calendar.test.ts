import { monthCells, shiftMonth } from '@/features/history/calendar';

test('December 2026: starts Tuesday, 31 days, active and today marked', () => {
  const cells = monthCells(2026, 11, new Set(['2026-12-16', '2026-12-19']), '2026-12-19');
  expect(cells.length % 7).toBe(0);
  expect(cells.slice(0, 2)).toEqual([null, null]);
  expect(cells[2]).toEqual({ date: '2026-12-01', day: 1, active: false, today: false });
  expect(cells.find((c) => c?.date === '2026-12-16')?.active).toBe(true);
  expect(cells.find((c) => c?.date === '2026-12-19')).toEqual({
    date: '2026-12-19',
    day: 19,
    active: true,
    today: true,
  });
  expect(cells.filter(Boolean)).toHaveLength(31);
});

test('February in a leap year has 29 days; shifting crosses the year', () => {
  expect(monthCells(2028, 1, new Set(), '').filter(Boolean)).toHaveLength(29);
  expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
  expect(shiftMonth(2026, 0, -1)).toEqual({ year: 2025, month: 11 });
});
