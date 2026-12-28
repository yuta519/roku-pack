import {
  canCreateCommunityEvent,
  canJoinCommunityEvent,
  createCommunity,
  createCommunityEvent,
  DEFAULT_COMMUNITIES_STATE,
  deleteCommunity,
  joinCommunity,
  leaveCommunity,
  rsvpCommunityEvent,
  sanitizeCommunitiesState,
  setCommunityOperator,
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

  test('deleteCommunity allows only host to delete community and cascades its events', () => {
    const c1 = createCommunity(DEFAULT_COMMUNITIES_STATE, { name: 'Club 1', hostId: 'Host' }, now);
    if (!c1.ok) throw new Error('expected ok');
    const c2 = createCommunity(c1.state, { name: 'Club 2', hostId: 'Host' }, now);
    if (!c2.ok) throw new Error('expected ok');
    const e1 = createCommunityEvent(
      c2.state,
      {
        communityId: c1.community.id,
        title: 'Event 1',
        date: '2026-12-28',
        time: '10:00',
        visibility: 'public',
        hostId: 'Host',
      },
      now,
    );
    if (!e1.ok) throw new Error('expected ok');
    const e2 = createCommunityEvent(
      e1.state,
      {
        communityId: c2.community.id,
        title: 'Event 2',
        date: '2026-12-29',
        time: '10:00',
        visibility: 'public',
        hostId: 'Host',
      },
      now,
    );
    if (!e2.ok) throw new Error('expected ok');

    // Non-host cannot delete
    const denied = deleteCommunity(e2.state, c1.community.id, 'Member');
    expect(denied.communities).toHaveLength(2);
    expect(denied.events).toHaveLength(2);

    // Host deletes Club 1 and its events, leaving Club 2 and Event 2 intact
    const deleted = deleteCommunity(e2.state, c1.community.id, 'Host');
    expect(deleted.communities.map((c) => c.id)).toEqual([c2.community.id]);
    expect(deleted.events.map((e) => e.id)).toEqual([e2.event.id]);
  });

  test('enforces owner/operator permissions for creating events (#177)', () => {
    const created = createCommunity(DEFAULT_COMMUNITIES_STATE, { name: 'Lift Club', hostId: 'Owner' }, now);
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const joined = joinCommunity(created.state, created.community.id, 'Member');
    expect(canCreateCommunityEvent(joined.communities[0], 'Owner')).toBe(true);
    expect(canCreateCommunityEvent(joined.communities[0], 'Member')).toBe(false);

    // Regular member cannot create event
    const blocked = createCommunityEvent(
      joined,
      {
        communityId: created.community.id,
        title: 'Unauthorized Event',
        date: '2026-12-28',
        time: '10:00',
        visibility: 'public',
        hostId: 'Member',
      },
      now,
    );
    expect(blocked).toEqual({ ok: false, error: 'Only the club owner or operators can create events.' });

    // Non-owner cannot promote operator
    const unauthorizedPromo = setCommunityOperator(joined, created.community.id, 'Member', true, 'Member');
    expect(unauthorizedPromo.communities[0].adminIds).toEqual([]);

    // Non-member cannot be promoted
    const nonMemberPromo = setCommunityOperator(joined, created.community.id, 'Stranger', true, 'Owner');
    expect(nonMemberPromo.communities[0].adminIds).toEqual([]);

    // Owner promotes Member to operator
    const promoted = setCommunityOperator(joined, created.community.id, 'Member', true, 'Owner');
    expect(promoted.communities[0].adminIds).toEqual(['Member']);
    expect(canCreateCommunityEvent(promoted.communities[0], 'Member')).toBe(true);

    // Promoted operator can create events
    const opEvent = createCommunityEvent(
      promoted,
      {
        communityId: created.community.id,
        title: 'Operator Event',
        date: '2026-12-29',
        time: '11:00',
        visibility: 'public',
        hostId: 'Member',
      },
      now,
    );
    expect(opEvent.ok).toBe(true);

    // Owner demotes Member
    const demoted = setCommunityOperator(promoted, created.community.id, 'Member', false, 'Owner');
    expect(demoted.communities[0].adminIds).toEqual([]);
    expect(canCreateCommunityEvent(demoted.communities[0], 'Member')).toBe(false);

    // Leaving clears operator status
    const left = leaveCommunity(promoted, created.community.id, 'Member');
    expect(left.communities[0].adminIds).toEqual([]);

    // sanitizeCommunitiesState defaults missing adminIds to [] and filters non-members
    const sanitized = sanitizeCommunitiesState({
      communities: [
        {
          id: 'c1',
          name: 'Club',
          hostId: 'Owner',
          memberIds: ['Owner', 'Member'],
          adminIds: ['Owner', 'Member', 'Ghost'],
        },
      ],
      events: [],
    });
    expect(sanitized.communities[0].adminIds).toEqual(['Member']);
  });
});
