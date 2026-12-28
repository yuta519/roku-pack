export type CommunityVisibility = 'public' | 'closed';
export type CommunityEventRsvp = 'going' | 'maybe' | 'declined';

export type Community = {
  id: string;
  name: string;
  description: string;
  hostId: string;
  memberIds: string[];
  adminIds?: string[];
  createdAt: string;
};

export type CommunityEvent = {
  id: string;
  communityId: string;
  title: string;
  description: string;
  date: string;
  time: string;
  location: string;
  visibility: CommunityVisibility;
  hostId: string;
  invitedIds: string[];
  rsvps: Record<string, CommunityEventRsvp>;
  createdAt: string;
};

export type CommunitiesState = {
  communities: Community[];
  events: CommunityEvent[];
};

export const COMMUNITIES_STORAGE_KEY = 'roku-pack.communities';
export const MAX_COMMUNITY_NAME_CHARS = 48;
export const MAX_COMMUNITY_DESC_CHARS = 200;
export const MAX_EVENT_TITLE_CHARS = 64;
export const MAX_EVENT_DESC_CHARS = 200;
export const MAX_EVENT_LOCATION_CHARS = 64;

export const DEFAULT_COMMUNITIES_STATE: CommunitiesState = {
  communities: [],
  events: [],
};

function cleanHandle(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim();
}

function uniqueSorted(ids: string[]): string[] {
  return Array.from(new Set(ids.map(cleanHandle).filter(Boolean))).sort((a, b) => a.localeCompare(b));
}

function normalizeVisibility(raw: unknown): CommunityVisibility {
  return raw === 'closed' ? 'closed' : 'public';
}

function normalizeRsvps(raw: unknown): Record<string, CommunityEventRsvp> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, CommunityEventRsvp> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const id = cleanHandle(k);
    if (!id) continue;
    if (v === 'going' || v === 'maybe' || v === 'declined') {
      out[id] = v;
    }
  }
  return out;
}

// Sanitizes raw JSON into a clean CommunitiesState and strips any unknown or email/auth metadata.
// Separate from GymGroup (issue 102): no mutual-friend requirement exists here.
export function sanitizeCommunitiesState(raw?: Record<string, unknown> | null): CommunitiesState {
  if (!raw || typeof raw !== 'object') {
    return { communities: [], events: [] };
  }

  const communities: Community[] = [];
  if (Array.isArray(raw.communities)) {
    for (const c of raw.communities) {
      if (!c || typeof c !== 'object') continue;
      const obj = c as Record<string, unknown>;
      const id = cleanHandle(obj.id);
      const name = cleanHandle(obj.name).slice(0, MAX_COMMUNITY_NAME_CHARS);
      const hostId = cleanHandle(obj.hostId);
      if (!id || !name || !hostId) continue;
      const memberIds = Array.isArray(obj.memberIds)
        ? uniqueSorted([hostId, ...obj.memberIds.filter((x): x is string => typeof x === 'string')])
        : [hostId];
      const memberSet = new Set(memberIds);
      const adminIds = Array.isArray(obj.adminIds)
        ? uniqueSorted(
            obj.adminIds.filter(
              (x): x is string => typeof x === 'string' && x.trim() !== hostId && memberSet.has(x.trim()),
            ),
          )
        : [];
      communities.push({
        id,
        name,
        description:
          typeof obj.description === 'string' ? obj.description.trim().slice(0, MAX_COMMUNITY_DESC_CHARS) : '',
        hostId,
        memberIds,
        adminIds,
        createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : '',
      });
    }
  }

  const events: CommunityEvent[] = [];
  if (Array.isArray(raw.events)) {
    for (const e of raw.events) {
      if (!e || typeof e !== 'object') continue;
      const obj = e as Record<string, unknown>;
      const id = cleanHandle(obj.id);
      const communityId = cleanHandle(obj.communityId);
      const title = cleanHandle(obj.title).slice(0, MAX_EVENT_TITLE_CHARS);
      const hostId = cleanHandle(obj.hostId);
      if (!id || !communityId || !title || !hostId) continue;
      const invitedIds = Array.isArray(obj.invitedIds)
        ? uniqueSorted(obj.invitedIds.filter((x): x is string => typeof x === 'string'))
        : [];
      events.push({
        id,
        communityId,
        title,
        description: typeof obj.description === 'string' ? obj.description.trim().slice(0, MAX_EVENT_DESC_CHARS) : '',
        date: typeof obj.date === 'string' ? obj.date.trim() : '',
        time: typeof obj.time === 'string' ? obj.time.trim() : '',
        location: typeof obj.location === 'string' ? obj.location.trim().slice(0, MAX_EVENT_LOCATION_CHARS) : '',
        visibility: normalizeVisibility(obj.visibility),
        hostId,
        invitedIds,
        rsvps: normalizeRsvps(obj.rsvps),
        createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : '',
      });
    }
  }

  return { communities, events };
}

export function createCommunity(
  state: CommunitiesState,
  input: { name: string; description?: string; hostId: string },
  now: Date = new Date(),
): { ok: true; state: CommunitiesState; community: Community } | { ok: false; error: string } {
  const name = cleanHandle(input.name).slice(0, MAX_COMMUNITY_NAME_CHARS);
  const hostId = cleanHandle(input.hostId);
  if (!name) return { ok: false, error: 'Enter a community name.' };
  if (!hostId) return { ok: false, error: 'Invalid host handle.' };

  const community: Community = {
    id: `com-${now.getTime()}-${state.communities.length + 1}`,
    name,
    description: cleanHandle(input.description ?? '').slice(0, MAX_COMMUNITY_DESC_CHARS),
    hostId,
    memberIds: [hostId],
    adminIds: [],
    createdAt: now.toISOString(),
  };

  return {
    ok: true,
    community,
    state: { ...state, communities: [...state.communities, community] },
  };
}

// Any member can join a Community directly (no mutual-friend requirement).
export function joinCommunity(state: CommunitiesState, communityId: string, memberIdRaw: string): CommunitiesState {
  const memberId = cleanHandle(memberIdRaw);
  if (!memberId) return state;
  return {
    ...state,
    communities: state.communities.map((c) =>
      c.id === communityId ? { ...c, memberIds: uniqueSorted([...c.memberIds, memberId]) } : c,
    ),
  };
}

export function leaveCommunity(state: CommunitiesState, communityId: string, memberIdRaw: string): CommunitiesState {
  const memberId = cleanHandle(memberIdRaw);
  if (!memberId) return state;
  return {
    ...state,
    communities: state.communities.map((c) =>
      c.id === communityId && c.hostId !== memberId
        ? {
            ...c,
            memberIds: c.memberIds.filter((id) => id !== memberId),
            adminIds: (c.adminIds ?? []).filter((id) => id !== memberId),
          }
        : c,
    ),
  };
}

export function canCreateCommunityEvent(community: Community, memberIdRaw: string): boolean {
  const memberId = cleanHandle(memberIdRaw);
  if (!memberId) return false;
  return community.hostId === memberId || (community.adminIds ?? []).includes(memberId);
}

export function setCommunityOperator(
  state: CommunitiesState,
  communityId: string,
  targetMemberIdRaw: string,
  isOperator: boolean,
  actorIdRaw: string,
): CommunitiesState {
  const targetMemberId = cleanHandle(targetMemberIdRaw);
  const actorId = cleanHandle(actorIdRaw);
  if (!targetMemberId || !actorId) return state;
  return {
    ...state,
    communities: state.communities.map((c) => {
      if (c.id !== communityId) return c;
      if (c.hostId !== actorId) return c;
      if (targetMemberId === c.hostId || !c.memberIds.includes(targetMemberId)) return c;
      const current = c.adminIds ?? [];
      const nextAdmins = isOperator
        ? uniqueSorted([...current, targetMemberId])
        : current.filter((id) => id !== targetMemberId);
      return { ...c, adminIds: nextAdmins };
    }),
  };
}

export function deleteCommunity(state: CommunitiesState, communityId: string, actorIdRaw: string): CommunitiesState {
  const actorId = cleanHandle(actorIdRaw);
  if (!actorId) return state;
  const target = state.communities.find((c) => c.id === communityId);
  if (!target || target.hostId !== actorId) return state;
  return {
    communities: state.communities.filter((c) => c.id !== communityId),
    events: state.events.filter((e) => e.communityId !== communityId),
  };
}

export function canJoinCommunityEvent(event: CommunityEvent, memberIdRaw: string): boolean {
  const memberId = cleanHandle(memberIdRaw);
  if (!memberId) return false;
  if (event.visibility === 'public') return true;
  return event.hostId === memberId || event.invitedIds.includes(memberId);
}

export function createCommunityEvent(
  state: CommunitiesState,
  input: {
    communityId: string;
    title: string;
    description?: string;
    date: string;
    time: string;
    location?: string;
    visibility: CommunityVisibility;
    hostId: string;
    invitedIds?: string[];
  },
  now: Date = new Date(),
): { ok: true; state: CommunitiesState; event: CommunityEvent } | { ok: false; error: string } {
  const community = state.communities.find((c) => c.id === input.communityId);
  if (!community) return { ok: false, error: 'Select a valid community.' };

  const title = cleanHandle(input.title).slice(0, MAX_EVENT_TITLE_CHARS);
  const hostId = cleanHandle(input.hostId);
  const date = cleanHandle(input.date);
  const time = cleanHandle(input.time);
  if (!title) return { ok: false, error: 'Enter an event title.' };
  if (!hostId) return { ok: false, error: 'Invalid host handle.' };
  if (!canCreateCommunityEvent(community, hostId)) {
    return { ok: false, error: 'Only the club owner or operators can create events.' };
  }
  if (!date || !time) return { ok: false, error: 'Enter a date and time.' };

  const event: CommunityEvent = {
    id: `evt-${now.getTime()}-${state.events.length + 1}`,
    communityId: community.id,
    title,
    description: cleanHandle(input.description ?? '').slice(0, MAX_EVENT_DESC_CHARS),
    date,
    time,
    location: cleanHandle(input.location ?? '').slice(0, MAX_EVENT_LOCATION_CHARS),
    visibility: normalizeVisibility(input.visibility),
    hostId,
    invitedIds: uniqueSorted(input.invitedIds ?? []),
    rsvps: { [hostId]: 'going' },
    createdAt: now.toISOString(),
  };

  return {
    ok: true,
    event,
    state: { ...state, events: [...state.events, event] },
  };
}

export function rsvpCommunityEvent(
  state: CommunitiesState,
  eventId: string,
  memberIdRaw: string,
  status: CommunityEventRsvp,
): { ok: true; state: CommunitiesState } | { ok: false; error: string } {
  const memberId = cleanHandle(memberIdRaw);
  if (!memberId) return { ok: false, error: 'Invalid member handle.' };
  const target = state.events.find((e) => e.id === eventId);
  if (!target) return { ok: false, error: 'Event not found.' };
  if (!canJoinCommunityEvent(target, memberId)) {
    return { ok: false, error: 'This event is closed and invite-only.' };
  }
  return {
    ok: true,
    state: {
      ...state,
      events: state.events.map((e) => (e.id === eventId ? { ...e, rsvps: { ...e.rsvps, [memberId]: status } } : e)),
    },
  };
}
