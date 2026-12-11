import { MAX_NOTE_LENGTH, noteLengthError } from '../src/log/save-note';

test('a note up to 5,000 characters can be saved', () => {
  expect(noteLengthError('a'.repeat(MAX_NOTE_LENGTH))).toBeNull();
});

test('a longer note is refused with a reason', () => {
  expect(noteLengthError('a'.repeat(MAX_NOTE_LENGTH + 1))).toBe('Too long to save. Please shorten it.');
});
