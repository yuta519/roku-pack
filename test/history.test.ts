import { makeEntry, type Entry } from '../src/entry';
import { buildHistory } from '../src/history';

const entry = (id: string, isoTime: string) => makeEntry(`note ${id}`, new Date(isoTime), id);

test('lists waiting entries first, then sheet rows, newest first', () => {
  const items = buildHistory(
    [entry('w1', '2026-12-10T10:00:00Z'), entry('w2', '2026-12-10T11:00:00Z')],
    [entry('s1', '2026-12-09T10:00:00Z'), entry('s2', '2026-12-09T11:00:00Z')],
  );

  expect(items.map((i) => [i.id, i.waiting])).toEqual([
    ['w2', true],
    ['w1', true],
    ['s2', false],
    ['s1', false],
  ]);
});

test('sorts sheet rows by created_at, not by row order', () => {
  const rows = [
    entry('mid', '2026-12-09T12:00:00Z'),
    entry('new', '2026-12-10T12:00:00Z'),
    entry('old', '2026-12-08T12:00:00Z'),
  ];

  expect(buildHistory([], rows).map((i) => i.id)).toEqual(['new', 'mid', 'old']);
});

test('compares times across time zones', () => {
  // 20:00-05:00 is 01:00Z next day, later than 00:30Z.
  const rows: Entry[] = [
    { id: 'toronto', date: '2026-12-10', raw_text: 'a', created_at: '2026-12-10T20:00:00-05:00' },
    { id: 'utc', date: '2026-12-11', raw_text: 'b', created_at: '2026-12-11T00:30:00+00:00' },
  ];

  expect(buildHistory([], rows).map((i) => i.id)).toEqual(['toronto', 'utc']);
});

test('puts rows with an unreadable created_at last', () => {
  const rows: Entry[] = [
    { id: 'blank', date: '', raw_text: 'typed in the sheet', created_at: '' },
    entry('dated', '2026-12-10T12:00:00Z'),
  ];

  expect(buildHistory([], rows).map((i) => i.id)).toEqual(['dated', 'blank']);
});

test('shows an entry once when it is both in the sheet and still waiting', () => {
  const a = entry('a', '2026-12-10T12:00:00Z');
  const items = buildHistory([a], [a]);

  expect(items.map((i) => [i.id, i.waiting])).toEqual([['a', true]]);
});
