import {
  addGroupMember,
  computeMutualFriends,
  createGymGroup,
  DEFAULT_COMMUNITY_STATE,
  deleteGymGroup,
  filterFeedByScope,
  type GroupSession,
  groupNameForSession,
  isFollowing,
  isSessionPast,
  nextUpcomingSessionForGroup,
  parseSessionTimestamp,
  removeGroupMember,
  sanitizeCommunityState,
  scheduleGroupSession,
  setSessionRsvp,
  splitSessionsByTime,
  summarizeSessionRsvps,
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

  test('deletes a gym group and cascades its sessions', () => {
    const base = {
      ...DEFAULT_COMMUNITY_STATE,
      followingIds: ['Alex'],
      followerIds: ['Alex'],
    };
    const g1 = createGymGroup(base, 'Group One', ['Alex'], new Date('2026-12-26T12:00:00.000Z'));
    expect(g1.ok).toBe(true);
    if (!g1.ok) return;
    const g2 = createGymGroup(g1.state, 'Group Two', ['Alex'], new Date('2026-12-26T12:01:00.000Z'));
    expect(g2.ok).toBe(true);
    if (!g2.ok) return;

    const s1 = scheduleGroupSession(
      g2.state,
      { groupId: g1.group.id, title: 'Session 1', date: '2026-12-28', time: '07:00' },
      'You',
      new Date('2026-12-26T12:02:00.000Z'),
    );
    expect(s1.ok).toBe(true);
    if (!s1.ok) return;
    const s2 = scheduleGroupSession(
      s1.state,
      { groupId: g2.group.id, title: 'Session 2', date: '2026-12-29', time: '08:00' },
      'You',
      new Date('2026-12-26T12:03:00.000Z'),
    );
    expect(s2.ok).toBe(true);
    if (!s2.ok) return;

    const after = deleteGymGroup(s2.state, g1.group.id);
    expect(after.groups.map((g) => g.id)).toEqual([g2.group.id]);
    expect(after.sessions.map((s) => s.id)).toEqual([s2.session.id]);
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

  test('parses session timestamps and identifies past vs upcoming sessions', () => {
    const now = new Date(2026, 11, 31, 12, 0, 0, 0);
    expect(parseSessionTimestamp({ date: '2026-12-28', time: '19:00' })).not.toBeNull();
    expect(parseSessionTimestamp({ date: '2026-02-31', time: '10:00' })).toBeNull();
    expect(parseSessionTimestamp({ date: 'invalid', time: '10:00' })).toBeNull();

    expect(isSessionPast({ date: '2026-12-28', time: '19:00' }, now)).toBe(true);
    expect(isSessionPast({ date: '2026-12-31', time: '11:59' }, now)).toBe(true);
    expect(isSessionPast({ date: '2026-12-31', time: '12:00' }, now)).toBe(false);
    expect(isSessionPast({ date: '2027-01-03', time: '09:00' }, now)).toBe(false);
    expect(isSessionPast({ date: 'tbd', time: '' }, now)).toBe(false);
  });

  test('splits sessions into sorted upcoming and past arrays and finds next group session', () => {
    const now = new Date(2026, 11, 31, 12, 0, 0, 0);
    const groups = [
      { id: 'g1', name: 'TEST', memberIds: ['Ryo', 'Taiki'], createdAt: '2026-12-01T00:00:00.000Z' },
      { id: 'g2', name: 'Morning Crew', memberIds: ['Alex'], createdAt: '2026-12-02T00:00:00.000Z' },
    ];
    const sessions: GroupSession[] = [
      {
        id: 's-past-old',
        groupId: 'g1',
        title: 'Old Bench',
        date: '2026-12-20',
        time: '18:00',
        location: '',
        rsvps: { You: 'going' as const },
        createdAt: '2026-12-10T00:00:00.000Z',
      },
      {
        id: 's-past-new',
        groupId: 'g1',
        title: 'Last Squats',
        date: '2026-12-28',
        time: '19:00',
        location: '',
        rsvps: { You: 'maybe' as const },
        createdAt: '2026-12-20T00:00:00.000Z',
      },
      {
        id: 's-up-late',
        groupId: 'g1',
        title: 'Later Pull',
        date: '2027-01-10',
        time: '19:00',
        location: '',
        rsvps: {},
        createdAt: '2026-12-21T00:00:00.000Z',
      },
      {
        id: 's-up-soon',
        groupId: 'g1',
        title: 'Next Push',
        date: '2027-01-02',
        time: '08:30',
        location: 'Downtown Gym',
        rsvps: { You: 'going' as const },
        createdAt: '2026-12-22T00:00:00.000Z',
      },
    ];

    const split = splitSessionsByTime(sessions, now);
    expect(split.upcoming.map((s) => s.id)).toEqual(['s-up-soon', 's-up-late']);
    expect(split.past.map((s) => s.id)).toEqual(['s-past-new', 's-past-old']);

    expect(nextUpcomingSessionForGroup(sessions, 'g1', now)?.id).toBe('s-up-soon');
    expect(nextUpcomingSessionForGroup(sessions, 'g2', now)).toBeNull();
    expect(groupNameForSession(sessions[0], groups)).toBe('TEST');
    expect(groupNameForSession({ groupId: 'missing' }, groups)).toBeNull();
  });

  test('summarizes per-member RSVPs including pending members and legacy orphan sessions', () => {
    const groups = [{ id: 'g1', name: 'TEST', memberIds: ['Ryo', 'Taiki'], createdAt: '2026-12-01T00:00:00.000Z' }];
    expect(summarizeSessionRsvps({ groupId: 'g1', rsvps: { You: 'going', Ryo: 'maybe' } }, groups, 'You')).toEqual({
      going: ['You'],
      maybe: ['Ryo'],
      declined: [],
      pending: ['Taiki'],
    });

    // Legacy session with missing group still summarizes recorded RSVPs gracefully
    expect(summarizeSessionRsvps({ groupId: 'deleted-group', rsvps: { Ryo: 'declined' } }, groups, 'You')).toEqual({
      going: [],
      maybe: [],
      declined: ['Ryo'],
      pending: [],
    });
  });

  test('deduplicates a member who updated their display name when keyed by stable user_id', () => {
    const groups = [
      {
        id: 'g1',
        name: 'タイキ師匠',
        memberIds: ['Ryo', 'Taiki'],
        memberUserIds: ['u-ryo', 'u-taiki'],
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ];
    // Backend returns updated display name "Yuta" in rsvps (from rsvpNames) and stable user_id in rsvpsByUserId,
    // while viewerHandle still holds the stale Google token name "Yuta Kawamura".
    const summary = summarizeSessionRsvps(
      {
        groupId: 'g1',
        rsvps: { Yuta: 'going' },
        rsvpsByUserId: { 'u-yuta': 'going' },
      },
      groups,
      'Yuta Kawamura',
      { viewerId: 'u-yuta' },
    );
    expect(summary).toEqual({
      going: ['Yuta'],
      maybe: [],
      declined: [],
      pending: ['Ryo', 'Taiki'],
    });
  });
});
