import { localDate, localTimestamp } from '@/domain/time';

test('the local date, and the local time with offset', () => {
  // The test script sets TZ=America/Toronto (UTC-5 in December).
  const at = new Date('2026-12-11T00:42:05Z');

  expect(localDate(at)).toBe('2026-12-10');
  expect(localTimestamp(at)).toBe('2026-12-10T19:42:05-05:00');
  expect(Date.parse(localTimestamp(at))).toBe(at.getTime() - (at.getTime() % 1000));
});
