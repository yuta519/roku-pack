import { duplicateLine, joinLines, newLine, removeSubmittedLines } from '@/features/log/voice-lines';

test('joins the non-empty lines, one per line of text', () => {
  expect(joinLines([newLine(' bench 60 '), newLine(''), newLine('squat 80')])).toBe('bench 60\nsquat 80');
});

test('after Save, removes only the lines that were submitted', () => {
  const a = newLine('bench 60');
  const b = newLine('squat 80');
  const submitted = [a, b];

  // A phrase arrived during the save, and line b was edited.
  const current = [a, { ...b, text: 'squat 85' }, newLine('row 40')];

  expect(removeSubmittedLines(current, submitted).map((l) => l.text)).toEqual(['squat 85', 'row 40']);
});

test('each new line gets its own id', () => {
  expect(newLine('a').id).not.toBe(newLine('a').id);
});

test('a line changed only by spaces during Save was still submitted, so it is cleared', () => {
  const a = newLine('bench 60');
  const current = [{ ...a, text: '  bench 60 ' }];

  expect(removeSubmittedLines(current, [a])).toEqual([]);
});

test('duplicateLine appends a copy with a new id when non-empty, otherwise returns unchanged', () => {
  const a = newLine('bench 60 for 8');
  const b = newLine('   ');
  const lines = [a, b];

  const duplicated = duplicateLine(lines, a.id);
  expect(duplicated).toHaveLength(3);
  expect(duplicated[2].text).toBe('bench 60 for 8');
  expect(duplicated[2].id).not.toBe(a.id);

  expect(duplicateLine(lines, b.id)).toBe(lines);
  expect(duplicateLine(lines, 999_999)).toBe(lines);
});
