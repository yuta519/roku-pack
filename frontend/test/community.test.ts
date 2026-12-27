import {
  addGroupMember,
  computeMutualFriends,
  createGymGroup,
  DEFAULT_COMMUNITY_STATE,
  filterFeedByScope,
  isFollowing,
  removeGroupMember,
  sanitizeCommunityState,
  scheduleGroupSession,
  setSessionRsvp,
  toggleFollow,
} from '@/domain/community';
import type { FeedItem } from '@/domain/workout/types';

function makeItem(id: string, author: string, isYou = false): FeedItem {
  return {
    id,
    author,
    isYou,
    date: '2026-12-26',
    started_at: '2026-12-26T10:00:00.000Z',
    finished_at: '2026-12-26T10:45:00.000Z',
    sets: [],
    voice_notes: [],
  };
}

describe('community graph', () => {
  test('toggles follow/unfollow without duplicates', () => {
    let state = toggleFollow(DEFAULT_COMMUNITY_STATE, 'Alex');
    expect(isFollowing(state, 'Alex')).toBe(true);
    state = toggleFollow(state, 'Alex');
    expect(isFollowing(state, 'Alex')).toBe(false);
    expect(state.followingIds).toEqual([]);
  });

  test('computes mutual friends as sorted intersection', () => {
    const mutuals = computeMutualFriends(['Sam', 'Alex', 'Kai'], ['Kai', 'Maya', 'Alex']);
    expect(mutuals).toEqual(['Alex', 'Kai']);
  });

  test('filters Activity feed by all, following, and mutuals scopes', () => {
    const items = [
      makeItem('w1', 'You', true),
      makeItem('w2', 'Alex', false), // mutual
      makeItem('w3', 'Sam', false), // following only
      makeItem('w4', 'Maya', false), // neither
    ];
    const following = ['Alex', 'Sam'];
    const followers = ['Alex'];

    expect(filterFeedByScope(items, 'all', following, 'You', followers).map((i) => i.id)).toEqual([
      'w1',
      'w2',
      'w3',
      'w4',
    ]);
    expect(filterFeedByScope(items, 'following', following, 'You', followers).map((i) => i.id)).toEqual([
      'w1',
      'w2',
      'w3',
    ]);
    expect(filterFeedByScope(items, 'mutuals', following, 'You', followers).map((i) => i.id)).toEqual(['w1', 'w2']);
  });

  test('enforces mutual-only guard for creating groups and adding members', () => {
    const base = {
      ...DEFAULT_COMMUNITY_STATE,
      followingIds: ['Alex', 'Sam'],
      followerIds: ['Alex', 'Kai'],
    };

    const rejected = createGymGroup(base, 'Morning Crew', ['Sam']);
    expect(rejected.ok).toBe(false);

    const created = createGymGroup(base, 'Morning Crew', ['Alex'], new Date('2026-12-26T12:00:00.000Z'));
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const addRejected = addGroupMember(created.state, created.group.id, 'Sam');
    expect(addRejected.ok).toBe(false);

    const removed = removeGroupMember(created.state, created.group.id, 'Alex');
    expect(removed.groups[0].memberIds).toEqual([]);
  });

  test('schedules group sessions and updates RSVP status', () => {
    const base = {
      ...DEFAULT_COMMUNITY_STATE,
      followingIds: ['Alex'],
      followerIds: ['Alex'],
    };
    const created = createGymGroup(base, 'Leg Day Squad', ['Alex'], new Date('2026-12-26T12:00:00.000Z'));
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const scheduled = scheduleGroupSession(
      created.state,
      { groupId: created.group.id, title: 'Heavy Squats', date: '2026-12-28', time: '07:30', location: 'Downtown Gym' },
      'You',
      new Date('2026-12-26T12:05:00.000Z'),
    );
    expect(scheduled.ok).toBe(true);
    if (!scheduled.ok) return;
    expect(scheduled.session.rsvps.You).toBe('going');

    const updated = setSessionRsvp(scheduled.state, scheduled.session.id, 'Alex', 'maybe');
    expect(updated.sessions[0].rsvps).toEqual({ You: 'going', Alex: 'maybe' });
  });

  test('strips email and auth metadata during sanitization', () => {
    const clean = sanitizeCommunityState({
      followingIds: ['Alex'],
      followerIds: ['Alex'],
      groups: [],
      sessions: [],
      email: 'private@example.com',
      google_sub: 'sub-123',
    });
    expect(clean).not.toHaveProperty('email');
    expect(clean).not.toHaveProperty('google_sub');
  });
});
