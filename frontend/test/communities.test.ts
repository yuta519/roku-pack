import {
  canJoinCommunityEvent,
  createCommunity,
  createCommunityEvent,
  DEFAULT_COMMUNITIES_STATE,
  joinCommunity,
  leaveCommunity,
  rsvpCommunityEvent,
  sanitizeCommunitiesState,
} from '@/domain/communities';

describe('communities and public/closed events', () => {
  const now = new Date('2026-12-26T15:00:00.000Z');

  test('allows non-mutual members to join and leave freely (host cannot leave)', () => {
    const created = createCommunity(
      DEFAULT_COMMUNITIES_STATE,
      { name: 'Toronto Morning Runners', description: 'Open run club', hostId: 'Host' },
      now,
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const joined = joinCommunity(created.state, created.community.id, 'Stranger');
    expect(joined.communities[0].memberIds).toEqual(['Host', 'Stranger']);

    const hostLeaveAttempt = leaveCommunity(joined, created.community.id, 'Host');
    expect(hostLeaveAttempt.communities[0].memberIds).toEqual(['Host', 'Stranger']);

    const afterLeave = leaveCommunity(joined, created.community.id, 'Stranger');
    expect(afterLeave.communities[0].memberIds).toEqual(['Host']);
  });

  test('public events allow anyone to join/RSVP; closed events restrict to host and invited members', () => {
    const com = createCommunity(DEFAULT_COMMUNITIES_STATE, { name: 'Open Gym', hostId: 'Host' }, now);
    expect(com.ok).toBe(true);
    if (!com.ok) return;

    const pubEvt = createCommunityEvent(
      com.state,
      {
        communityId: com.community.id,
        title: 'Sunday Open Lift',
        date: '2026-12-28',
        time: '10:00',
        location: 'Downtown',
        visibility: 'public',
        hostId: 'Host',
      },
      now,
    );
    expect(pubEvt.ok).toBe(true);
    if (!pubEvt.ok) return;
    expect(canJoinCommunityEvent(pubEvt.event, 'Anyone')).toBe(true);
    const pubRsvp = rsvpCommunityEvent(pubEvt.state, pubEvt.event.id, 'Anyone', 'going');
    expect(pubRsvp.ok).toBe(true);
    if (!pubRsvp.ok) return;
    expect(pubRsvp.state.events[0].rsvps.Anyone).toBe('going');

    const closedEvt = createCommunityEvent(
      pubRsvp.state,
      {
        communityId: com.community.id,
        title: 'Invite-Only Meet',
        date: '2026-12-30',
        time: '18:00',
        visibility: 'closed',
        hostId: 'Host',
        invitedIds: ['InvitedFriend'],
      },
      now,
    );
    expect(closedEvt.ok).toBe(true);
    if (!closedEvt.ok) return;
    expect(canJoinCommunityEvent(closedEvt.event, 'Host')).toBe(true);
    expect(canJoinCommunityEvent(closedEvt.event, 'InvitedFriend')).toBe(true);
    expect(canJoinCommunityEvent(closedEvt.event, 'Uninvited')).toBe(false);

    const blockedRsvp = rsvpCommunityEvent(closedEvt.state, closedEvt.event.id, 'Uninvited', 'going');
    expect(blockedRsvp.ok).toBe(false);

    const invitedRsvp = rsvpCommunityEvent(closedEvt.state, closedEvt.event.id, 'InvitedFriend', 'maybe');
    expect(invitedRsvp.ok).toBe(true);
    if (!invitedRsvp.ok) return;
    expect(invitedRsvp.state.events[1].rsvps.InvitedFriend).toBe('maybe');
  });

  test('strips email and auth metadata during sanitization', () => {
    const clean = sanitizeCommunitiesState({
      communities: [],
      events: [],
      email: 'secret@example.com',
      google_sub: 'sub-999',
    });
    expect(clean).not.toHaveProperty('email');
    expect(clean).not.toHaveProperty('google_sub');
  });
});
