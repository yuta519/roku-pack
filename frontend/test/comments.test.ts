import {
  canDeleteComment,
  MAX_COMMENT_CHARS,
  MAX_COMMENTS_PER_WORKOUT,
  validateCommentBody,
} from '@/domain/workout/comments';

describe('comments domain', () => {
  test('enforces expected limits', () => {
    expect(MAX_COMMENT_CHARS).toBe(280);
    expect(MAX_COMMENTS_PER_WORKOUT).toBe(50);
  });

  test('validateCommentBody trims valid comments and rejects empty or oversized ones', () => {
    expect(validateCommentBody('   ')).toEqual({ ok: false, error: 'Comment cannot be empty.' });
    expect(validateCommentBody('')).toEqual({ ok: false, error: 'Comment cannot be empty.' });

    expect(validateCommentBody('  Nice lift!  ')).toEqual({ ok: true, body: 'Nice lift!' });

    const exact = 'a'.repeat(MAX_COMMENT_CHARS);
    expect(validateCommentBody(` ${exact} `)).toEqual({ ok: true, body: exact });

    const tooLong = 'a'.repeat(MAX_COMMENT_CHARS + 1);
    expect(validateCommentBody(tooLong)).toEqual({
      ok: false,
      error: `Comment must be ${MAX_COMMENT_CHARS} characters or fewer.`,
    });
  });

  test('canDeleteComment allows comment author or workout owner', () => {
    expect(canDeleteComment({ isYou: true }, false)).toBe(true);
    expect(canDeleteComment({ isYou: false }, true)).toBe(true);
    expect(canDeleteComment({ isYou: true }, true)).toBe(true);
    expect(canDeleteComment({ isYou: false }, false)).toBe(false);
  });
});
