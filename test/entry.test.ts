import { makeEntry } from '../src/entry';

test('uses the local date and local time with offset', () => {
  // The test script sets TZ=America/Toronto (UTC-5 in December).
  const entry = makeEntry('bench 60 kilo 10 reps then 8', new Date('2026-12-11T00:42:05Z'), 'id-1');
  expect(entry).toEqual({
    id: 'id-1',
    date: '2026-12-10',
    raw_text: 'bench 60 kilo 10 reps then 8',
    created_at: '2026-12-10T19:42:05-05:00',
  });
});

test('makes a new random UUID by default', () => {
  const id = makeEntry('a').id;
  expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  expect(makeEntry('a').id).not.toEqual(id);
});

test('keeps the text exactly as typed, spaces and line breaks included', () => {
  expect(makeEntry('  bench 60\nthen 8  ').raw_text).toBe('  bench 60\nthen 8  ');
});
