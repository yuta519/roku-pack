import type { WorkoutComment } from '@/domain/workout/types';

export const MAX_COMMENT_CHARS = 280;
export const MAX_COMMENTS_PER_WORKOUT = 50;

export type CommentValidation = { ok: true; body: string } | { ok: false; error: string };

/** Validate and trim a comment body (1..MAX_COMMENT_CHARS characters after trimming). */
export function validateCommentBody(raw: string): CommentValidation {
  const body = raw.trim();
  if (!body) {
    return { ok: false, error: 'Comment cannot be empty.' };
  }
  if (body.length > MAX_COMMENT_CHARS) {
    return { ok: false, error: `Comment must be ${MAX_COMMENT_CHARS} characters or fewer.` };
  }
  return { ok: true, body };
}

/** Only the comment author or the workout owner may delete a comment. */
export function canDeleteComment(comment: Pick<WorkoutComment, 'isYou'>, isWorkoutOwner: boolean): boolean {
  return comment.isYou || isWorkoutOwner;
}
