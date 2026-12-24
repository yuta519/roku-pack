import {
  applyReactionToggle,
  canReactToWorkout,
  DEFAULT_REACTION,
  isReactionEmoji,
  REACTION_EMOJIS,
  summarizeKudos,
} from '@/domain/workout/kudos';
import type { Kudos } from '@/domain/workout/types';

describe('kudos domain', () => {
  test('DEFAULT_REACTION is fire and included in REACTION_EMOJIS', () => {
    expect(DEFAULT_REACTION).toBe('🔥');
    expect(REACTION_EMOJIS).toEqual(['🔥', '💪', '👏', '🎉']);
    expect(isReactionEmoji('🔥')).toBe(true);
    expect(isReactionEmoji('💩')).toBe(false);
    expect(isReactionEmoji(null)).toBe(false);
  });

  test('canReactToWorkout enforces friends-only reactions', () => {
    expect(canReactToWorkout(true)).toBe(false);
    expect(canReactToWorkout(false)).toBe(true);
  });

  test('summarizeKudos counts emojis, identifies myReaction, and orders by REACTION_EMOJIS', () => {
    const kudos: Kudos[] = [
      { emoji: '👏', author: 'Alex', isYou: false, created_at: '2026-12-15T10:00:00Z' },
      { emoji: '🔥', author: 'You', isYou: true, created_at: '2026-12-15T10:01:00Z' },
      { emoji: '👏', author: 'Sam', isYou: false, created_at: '2026-12-15T10:02:00Z' },
    ];

    expect(summarizeKudos(kudos)).toEqual({
      total: 3,
      counts: { '👏': 2, '🔥': 1 },
      myReaction: '🔥',
      entries: [
        { emoji: '🔥', count: 1, isMine: true },
        { emoji: '👏', count: 2, isMine: false },
      ],
    });
  });

  test('summarizeKudos handles empty list', () => {
    expect(summarizeKudos([])).toEqual({
      total: 0,
      counts: {},
      myReaction: null,
      entries: [],
    });
  });

  test('applyReactionToggle adds, switches, and removes only the current user reaction', () => {
    const friendKudos: Kudos = { emoji: '💪', author: 'Alex', isYou: false, created_at: '2026-12-15T09:00:00Z' };

    // Add default reaction
    const added = applyReactionToggle([friendKudos], {
      emoji: '🔥',
      author: 'You',
      created_at: '2026-12-15T10:00:00Z',
    });
    expect(added).toEqual([
      friendKudos,
      { emoji: '🔥', author: 'You', isYou: true, created_at: '2026-12-15T10:00:00Z' },
    ]);

    // Switch to another emoji (replaces existing user reaction)
    const switched = applyReactionToggle(added, {
      emoji: '👏',
      author: 'You',
      created_at: '2026-12-15T10:01:00Z',
    });
    expect(switched).toEqual([
      friendKudos,
      { emoji: '👏', author: 'You', isYou: true, created_at: '2026-12-15T10:01:00Z' },
    ]);

    // Tap same emoji again -> removes user reaction, keeps friend reaction
    const removed = applyReactionToggle(switched, {
      emoji: '👏',
      author: 'You',
      created_at: '2026-12-15T10:02:00Z',
    });
    expect(removed).toEqual([friendKudos]);
  });
});
